// node scripts/pitch-qr.mjs — QR codes for the pitch deck, generated locally (npm qrcode), no web service.
import QRCode from 'qrcode';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const out = resolve(import.meta.dirname, '../pitch');
const codes = { 'qr-itch.svg': 'https://scheppers.itch.io/the-last-frequency', 'qr-github.svg': 'https://github.com/scheppersstudio/the-last-frequency' };
for (const [file, url] of Object.entries(codes)) {
  const svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#05080c', light: '#e8f1ff' } });
  writeFileSync(resolve(out, file), svg);
  console.log(`[qr] ${file} → ${url}`);
}
