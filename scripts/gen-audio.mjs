// npm run gen:audio  — generates every voice line / SFX / ambience / music track with ElevenLabs.
// Skips files that already exist, so it can be re-run after adding lines to src/data/dialogue.js
// (+ an entry in src/audio/voices.js) or sounds to src/audio/sounds.js.
//   node scripts/gen-audio.mjs [--dry] [--force] [--only id,id] [--kind vo|sfx|amb|music] [--prio P1,P2]
// Output: public/assets/audio/{vo,sfx,amb,music}/<id>.mp3
// Key: never printed. Read from .env.local (ELEVENLABS_API_KEY); the file wins over a preset shell variable.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { DIALOGUE } from '../src/data/dialogue.js';
import { VOICES, VO, VO_MODELS } from '../src/audio/voices.js';
import { SOUNDS } from '../src/audio/sounds.js';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, 'public/assets/audio');
// folder 'src': source recordings that a script cuts up (not shipped), e.g. walking sequences -> footsteps
const SRC = resolve(ROOT, 'audio-src');
const outPath = (j) => (j.kind === 'src' ? resolve(SRC, `${j.id}.mp3`) : resolve(OUT, j.file));
const API = 'https://api.elevenlabs.io';
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : null);
const only = opt('only')?.split(',');
const kind = opt('kind');
const prios = opt('prio')?.split(',');
const dry = flag('dry');
const force = flag('force');

// --- key (never logged) ----------------------------------------------------------------
const envFile = resolve(ROOT, '.env.local');
if (existsSync(envFile)) {
  for (const l of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*ELEVENLABS_API_KEY\s*=\s*(.*?)\s*$/);
    if (m) process.env.ELEVENLABS_API_KEY = m[1].replace(/^["']|["']$/g, '');
  }
}
const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) {
  console.error('ELEVENLABS_API_KEY missing (.env.local)');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(path, { method = 'GET', body, query = '', binary = false } = {}) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(API + path + query, {
      method,
      headers: { 'xi-api-key': KEY, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) return binary ? Buffer.from(await res.arrayBuffer()) : res.json();
    const text = (await res.text()).slice(0, 300);
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await sleep(2000 * (attempt + 1));
      continue;
    }
    const err = new Error(`${method} ${path} -> ${res.status} ${text}`);
    err.status = res.status;
    throw err;
  }
}

async function credits() {
  const s = await call('/v1/user/subscription');
  return { used: s.character_count, limit: s.character_limit, slots: s.voice_slots_used, slotLimit: s.voice_limit };
}

// --- voices: make sure the casting is in this account --------------------------------------
async function ensureVoices() {
  const mine = new Set((await call('/v2/voices', { query: '?page_size=100' })).voices.map((v) => v.voice_id));
  for (const [who, v] of Object.entries(VOICES)) {
    if (mine.has(v.id)) continue;
    console.log(`[voice] adding ${who}: ${v.name}`);
    if (dry) continue;
    const q = new URLSearchParams({ search: v.name.split(' – ')[0], page_size: '30', language: 'en' });
    const found = (await call('/v1/shared-voices', { query: '?' + q })).voices.find((x) => x.voice_id === v.id);
    if (!found) throw new Error(`library voice ${v.id} (${who}) not found`);
    try {
      await call(`/v1/voices/add/${found.public_owner_id}/${v.id}`, { method: 'POST', body: { new_name: v.name } });
    } catch (e) {
      if (e.status !== 401) throw e;
      console.warn(`[voice] cannot add ${who} (API key lacks voices_write): trying the library voice directly`);
    }
  }
}

// --- jobs ------------------------------------------------------------------------------------
const jobs = [];
for (const [id, d] of Object.entries(VO)) {
  const line = DIALOGUE[id];
  if (!line) throw new Error(`voices.js has ${id} but dialogue.js does not`);
  jobs.push({ kind: 'vo', id, file: `vo/${id}.mp3`, speaker: line.speaker, text: `${d.tag} ${line.text}`, hero: !!d.hero, prio: 'P1' });
}
for (const id of Object.keys(DIALOGUE)) if (!VO[id]) console.warn(`[warn] dialogue line ${id} has no entry in src/audio/voices.js`);
for (const s of SOUNDS) {
  jobs.push({ kind: s.folder, id: s.id, file: `${s.folder}/${s.id}.mp3`, prompt: s.prompt, dur: s.dur, loop: s.loop, prio: s.prio });
}

const todo = jobs.filter((j) => (!only || only.includes(j.id)) && (!kind || j.kind === kind) && (!prios || prios.includes(j.prio)) && (force || !existsSync(outPath(j))));
console.log(`[gen] ${todo.length} to generate, ${jobs.length - todo.length} skipped (exist/filtered)`);

async function run(j) {
  const path = outPath(j);
  mkdirSync(resolve(path, '..'), { recursive: true });
  let audio;
  if (j.kind === 'vo') {
    const voice = VOICES[j.speaker];
    if (!voice) throw new Error(`no voice for speaker ${j.speaker}`);
    const model = j.hero ? VO_MODELS.hero : VO_MODELS.normal;
    audio = await call(`/v1/text-to-speech/${voice.id}`, { method: 'POST', query: '?output_format=mp3_44100_64', body: { text: j.text, model_id: model }, binary: true });
  } else if (j.kind === 'music') {
    const body = { prompt: j.prompt, music_length_ms: Math.round(j.dur * 1000), force_instrumental: true, model_id: 'music_v2' };
    try {
      audio = await call('/v1/music', { method: 'POST', query: '?output_format=mp3_44100_128', body, binary: true });
    } catch (e) {
      if (e.status !== 400 && e.status !== 422) throw e;
      audio = await call('/v1/music', { method: 'POST', query: '?output_format=mp3_44100_128', body: { ...body, model_id: 'music_v1' }, binary: true });
    }
  } else {
    const body = { text: j.prompt, duration_seconds: j.dur, prompt_influence: 0.5, model_id: 'eleven_text_to_sound_v3', ...(j.loop ? { loop: true } : {}) };
    try {
      audio = await call('/v1/sound-generation', { method: 'POST', query: '?output_format=mp3_44100_64', body, binary: true });
    } catch (e) {
      if (e.status !== 422 || !body.loop) throw e;
      delete body.loop; // model without loop support: the game crossfades the loop instead
      audio = await call('/v1/sound-generation', { method: 'POST', query: '?output_format=mp3_44100_64', body, binary: true });
    }
  }
  writeFileSync(path, audio);
  return audio.length;
}

const before = await credits();
console.log(`[credits] used ${before.used} / ${before.limit}  (remaining ${before.limit - before.used}); voice slots ${before.slots}/${before.slotLimit}`);
if (dry) {
  for (const j of todo) console.log(`  would generate ${j.file}${j.kind === 'vo' ? ` (${j.speaker}, ${j.hero ? 'v4' : 'v4 turbo'}, ${j.text.length} chars)` : ` (${j.dur}s)`}`);
  process.exit(0);
}
if (todo.some((j) => j.kind === 'vo')) await ensureVoices();

let done = 0, bytes = 0;
const failed = [];
const queue = [...todo].sort((a, b) => ({ vo: 0, amb: 1, sfx: 2, music: 3 })[a.kind] - ({ vo: 0, amb: 1, sfx: 2, music: 3 })[b.kind]);
await Promise.all(Array.from({ length: 3 }, async () => {
  while (queue.length) {
    const j = queue.shift();
    try {
      bytes += await run(j);
      console.log(`[${++done}/${todo.length}] ${j.file}`);
    } catch (e) {
      failed.push(j.id);
      console.error(`[fail] ${j.id}: ${e.message}`);
    }
  }
}));
const after = await credits();
console.log(`[done] ${done} generated, ${failed.length} failed${failed.length ? ' (' + failed.join(', ') + ')' : ''}, ${(bytes / 1048576).toFixed(1)} MB`);
console.log(`[credits] spent ${after.used - before.used}; used ${after.used} / ${after.limit}; remaining ${after.limit - after.used}`);
