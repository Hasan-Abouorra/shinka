/**
 * Netz eines simulierten Geräts: ein HTTP-Proxy je Browser-Kontext, der sich abschalten lässt.
 *
 * Abschalten trennt alle laufenden Verbindungen des Geräts und lehnt neue ab, auch die der Worker,
 * in denen PowerSync synchronisiert. So verliert das Gerät das Netz wie bei einem Funkloch, während
 * das andere weiterarbeitet. Hostnamen unter `.shinka.test` leitet der Proxy an diesen Rechner weiter.
 */
import { Agent, createServer, request as httpRequest } from 'node:http';
import { connect } from 'node:net';

const TEST_DOMAIN = /\.shinka\.test$/;

export class DeviceNetwork {
  #online = true;
  #sockets = new Set();
  #server;
  /** Eigener Verbindungspool je Gerät: Abschalten trifft nie Verbindungen des anderen Geräts. */
  #agent = new Agent({ keepAlive: false });

  constructor(name, targetHost = '127.0.0.1') {
    this.name = name;
    this.targetHost = targetHost;
  }

  get online() {
    return this.#online;
  }

  async start() {
    this.#server = createServer((request, response) => this.#forward(request, response));
    this.#server.on('connect', (request, socket, head) => this.#tunnel(request, socket, head));
    this.#server.on('connection', (socket) => this.#track(socket));
    await new Promise((resolve) => this.#server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${this.#server.address().port}`;
  }

  setOnline(online) {
    this.#online = online;
    if (!online) {
      for (const socket of this.#sockets) {
        socket.destroy();
      }
      this.#sockets.clear();
    }
  }

  async stop() {
    this.setOnline(false);
    await new Promise((resolve) => this.#server.close(resolve));
  }

  #track(socket) {
    this.#sockets.add(socket);
    socket.on('close', () => this.#sockets.delete(socket));
  }

  #target(hostname) {
    return TEST_DOMAIN.test(hostname) ? this.targetHost : hostname;
  }

  #forward(request, response) {
    if (!this.#online) {
      request.socket.destroy();
      return;
    }
    const url = new URL(request.url);
    const upstream = httpRequest(
      {
        host: this.#target(url.hostname),
        port: url.port || 80,
        method: request.method,
        path: `${url.pathname}${url.search}`,
        headers: request.headers,
        agent: this.#agent,
      },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(response);
        // Reißt die Verbindung zum Dienst ab, merkt das der Browser sofort, statt auf einen toten Strom zu warten.
        answer.on('aborted', () => response.destroy());
        answer.on('error', () => response.destroy());
      },
    );
    upstream.on('socket', (socket) => this.#track(socket));
    upstream.on('error', () => response.destroy());
    response.on('close', () => upstream.destroy());
    request.pipe(upstream);
  }

  #tunnel(request, socket, head) {
    if (!this.#online) {
      socket.destroy();
      return;
    }
    const [host, port] = request.url.split(':');
    const upstream = connect(Number(port), this.#target(host), () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    this.#track(socket);
    this.#track(upstream);
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  }
}
