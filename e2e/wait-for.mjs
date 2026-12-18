#!/usr/bin/env node
/**
 * Wartet, bis eine Adresse mit 2xx antwortet. Für den Start der Dienste vor dem Ende-zu-Ende-Test.
 * Aufruf: node e2e/wait-for.mjs <url> [sekunden]
 */
const [url, seconds = '90'] = process.argv.slice(2);
const deadline = Date.now() + Number(seconds) * 1000;
while (Date.now() < deadline) {
  try {
    const response = await fetch(url);
    if (response.ok) {
      console.log(`${url} antwortet`);
      process.exit(0);
    }
  } catch {
    // Dienst startet noch.
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
console.error(`${url} antwortet nach ${seconds} Sekunden nicht`);
process.exit(1);
