// Transcribes generated clips to verify audio tags are not read aloud. Usage: node --env-file=.env.local scripts/audio/stt-check.mjs id...
import { readFileSync } from 'node:fs';
const key = process.env.ELEVENLABS_API_KEY;
for (const id of process.argv.slice(2)) {
  const fd = new FormData();
  fd.append('model_id', 'scribe_v1');
  fd.append('file', new Blob([readFileSync(`public/assets/audio/vo/${id}.mp3`)], { type: 'audio/mpeg' }), `${id}.mp3`);
  const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': key }, body: fd });
  const j = await r.json();
  console.log(id, r.status, JSON.stringify(j.text ?? j.detail?.message ?? j).slice(0, 200));
}
