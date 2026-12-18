/**
 * Nimmt zwei Geräte nebeneinander auf, mit Beschriftung des Schritts und dem Netzstatus jedes Geräts.
 *
 * Jedes Gerät liefert seine Bilder über das Screencast-Protokoll von Chromium. Eine eigene Seite, das
 * Studio, setzt beide mit Beschriftung zusammen; deren Bilder werden mit ihrer Zeit gespeichert und
 * am Ende mit ffmpeg zu einem MP4 mit fester Bildrate.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const STUDIO = `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>
  html,body{margin:0;background:#070C1F;color:#EEF0F7;font-family:Inter,"Noto Sans","DejaVu Sans",sans-serif}
  header{padding:22px 40px 0}
  .kicker{color:#A3ACCD;font-size:15px;letter-spacing:.02em}
  h1{margin:6px 0 0;font-size:25px;font-weight:650;min-height:64px;line-height:1.3}
  main{display:flex;gap:40px;justify-content:center;padding:18px 40px 28px}
  .device{display:flex;flex-direction:column;gap:10px}
  .label{display:flex;justify-content:space-between;align-items:center;font-size:16px}
  .badge{display:flex;align-items:center;gap:8px;border-radius:999px;padding:4px 12px;border:1px solid}
  .on{color:#5CD39A;border-color:#5CD39A55}.off{color:#FF8A80;border-color:#FF8A8055}
  .dot{width:9px;height:9px;border-radius:50%;background:currentColor}
  .screen{width:430px;height:780px;border-radius:22px;overflow:hidden;border:1px solid rgba(196,208,255,.18);background:#0C1430}
  .screen img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}
</style></head><body>
<header><div class="kicker" id="kicker"></div><h1 id="caption"></h1></header>
<main>
  <section class="device"><div class="label"><b>Gerät A</b><span class="badge on" id="net-a"><span class="dot"></span><span>Online</span></span></div><div class="screen"><img id="frame-a" alt=""></div></section>
  <section class="device"><div class="label"><b>Gerät B</b><span class="badge on" id="net-b"><span class="dot"></span><span>Online</span></span></div><div class="screen"><img id="frame-b" alt=""></div></section>
</main>
<script>
  window.setFrame = (id, data) => { document.getElementById('frame-' + id).src = 'data:image/jpeg;base64,' + data; };
  window.setCaption = (kicker, caption) => { document.getElementById('kicker').textContent = kicker; document.getElementById('caption').textContent = caption; };
  window.setNetwork = (id, online) => { const b = document.getElementById('net-' + id); b.className = 'badge ' + (online ? 'on' : 'off'); b.lastChild.textContent = online ? 'Online' : 'Offline'; };
</script></body></html>`;

export const DEVICE_VIEWPORT = { width: 430, height: 780 };
const STUDIO_VIEWPORT = { width: 1020, height: 940 };

export class Recorder {
  #frames = [];
  #studio;
  #sessions = [];

  static async start(browser) {
    const recorder = new Recorder();
    const context = await browser.newContext({ viewport: STUDIO_VIEWPORT, deviceScaleFactor: 1 });
    recorder.#studio = await context.newPage();
    await recorder.#studio.setContent(STUDIO);
    const cdp = await context.newCDPSession(recorder.#studio);
    cdp.on('Page.screencastFrame', ({ data, sessionId, metadata }) => {
      recorder.#frames.push({ data, time: metadata.timestamp });
      void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, everyNthFrame: 1 });
    recorder.#sessions.push(cdp);
    return recorder;
  }

  /** Spiegelt die Seite eines Geräts ins Studio. */
  async attach(id, page) {
    const cdp = await page.context().newCDPSession(page);
    cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
      void this.#studio.evaluate(([target, image]) => globalThis.setFrame(target, image), [id, data]).catch(() => {});
      void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
    this.#sessions.push(cdp);
  }

  async caption(kicker, text) {
    await this.#studio.evaluate(([k, c]) => globalThis.setCaption(k, c), [kicker, text]);
  }

  async network(id, online) {
    await this.#studio.evaluate(([target, state]) => globalThis.setNetwork(target, state), [id, online]);
  }

  /** Schreibt das Video; das letzte Bild bleibt `holdSeconds` stehen. */
  async finish(path, holdSeconds = 2) {
    for (const cdp of this.#sessions) {
      await cdp.send('Page.stopScreencast').catch(() => {});
    }
    const frames = this.#frames;
    if (frames.length === 0) {
      throw new Error('Keine Bilder aufgenommen');
    }
    const dir = `${path}.frames`;
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const lines = ['ffconcat version 1.0'];
    frames.forEach((frame, index) => {
      const file = join(dir, `${String(index).padStart(6, '0')}.jpg`);
      writeFileSync(file, Buffer.from(frame.data, 'base64'));
      const next = frames[index + 1];
      const duration = next === undefined ? holdSeconds : Math.max(next.time - frame.time, 0.001);
      lines.push(`file '${file}'`, `duration ${duration.toFixed(3)}`);
    });
    lines.push(`file '${join(dir, `${String(frames.length - 1).padStart(6, '0')}.jpg`)}'`);
    writeFileSync(join(dir, 'list.ffconcat'), `${lines.join('\n')}\n`);
    const ffmpeg = spawnSync(
      'ffmpeg',
      ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.ffconcat'),
        '-vf', 'fps=25,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
        '-movflags', '+faststart', path],
      { encoding: 'utf8' },
    );
    if (ffmpeg.status !== 0) {
      throw new Error(`ffmpeg: ${ffmpeg.stderr}`);
    }
    rmSync(dir, { recursive: true, force: true });
    return path;
  }
}
