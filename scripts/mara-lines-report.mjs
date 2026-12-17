// Writes reports/MARA-lines.md: every place a MARA (and ELIAS) line can play, its trigger, priority and
// what the DialogueDirector does with it now, plus the counts from two fullruns
// (reports/MARA-fullrun-before.json / -after.json, written by test:fullrun with FR_TAG=before|after).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(resolve(root, p)).href);
const { DIALOGUE } = await imp('src/data/dialogue.js');
const { PRIORITY, CUT, SHORT, HELP, BOSS_MARA } = await imp('src/data/linePriority.js');
const runs = Object.fromEntries(['before', 'after'].map((k) => {
  const f = resolve(root, `reports/MARA-fullrun-${k}.json`);
  return [k, existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : []];
}));

// where each line is called from, and on what
const TRIGGER = {
  n_hook_mara_call: 'Cutscene COLDOPEN shot `signal` (src/data/cutscenes.js)',
  c2_log_mara: 'Cutscene OPENING shot `last_log`',
  f_mara_01: 'ForestScene radio pickup (E on the radio)',
  c2_mara_years: 'ForestScene radio pickup, after f_elias_01',
  c2_mara_close: 'ForestScene radio pickup',
  f_mara_02: 'ForestScene radio pickup (last line)',
  n_gun_hint: 'ForestScene first Echo in sight (`#showShootHint`)',
  f_mara_03: 'ForestScene first Echo defeated (`#afterEcho`)',
  n4_relay_mara: 'trailRelay: lamps lit (call removed)',
  f_mara_guard: 'HatchLock wave 1',
  f_mara_key: 'StoryDirector `story:hatch_clear` (mark hatch_waves_clear)',
  hint_1473: 'FrequencyPuzzle: 20 s on the generator terminal without the number',
  hint_886: 'FrequencyPuzzle: 20 s on the hatch lock',
  hint_612: 'FrequencyPuzzle: 20 s on a reactor node',
  fa_mara_04: 'FacilityScene arrival (after the grates ambush)',
  fa_mara_power: 'StoryDirector `story:facility_power` (mark power)',
  fa_mara_sleep: 'FacilityScene sleeper hall entry',
  t_mara_01: 'StoryDirector `story:tunnel_enter`',
  t_mara_02: 'StoryDirector `story:armory` (cannon:equip) — beat removed',
  t_mara_09: 'TunnelScene, 2 s after the side-room scene',
  r_mara_06: 'ReactorScene start (+1.4 s)',
  r_mara_boss: 'ReactorScene `#startBoss` (+5.5 s, or +1.5 s on a retry)',
  b_mara_01: 'StoryDirector `story:boss_intro` (boss:intro)',
  n_boss_crystal_01: 'Boss.js first crystal exposed',
  n_boss_crystal_02: 'Boss.js crystal exposed again (30 s cooldown)',
  n_boss_crystal_03: 'Boss.js shot a covered crystal (14 s cooldown) + Tutorial `glow` tip',
  n_boss_crystal_last: 'Boss.js two crystals broken',
  b_mara_02: 'StoryDirector `story:boss_phase2` (boss:phase 2)',
  b_mara_03: 'StoryDirector `story:boss_dead` — beat removed',
  r_mara_07: 'ReactorScene `#bossDown` (+1.2 s, after r_elias_boss)',
  r_mara_08: 'ReactorScene: walk within 5.5 m of her hologram at the choice',
  n_cs_heart_mara: 'Cutscene HEART',
  n_cs_choice_mara_1: 'Cutscene CHOICE',
  n_cs_choice_mara_2: 'Cutscene CHOICE',
  endA_mara: 'Cutscene ENDING_A',
  endB_mara: 'Cutscene ENDING_B',
  n_tip_crouch: 'Tutorial `crouch` tip (an Echo near after the first fight)',
  n_hide_01: 'Tutorial `hide` tip (a hiding spot + an Echo near)',
  n_freq_lure: 'Tutorial `lure` tip (an ammo crate in reach)',
  n_freq_stun: 'Tutorial `stun` tip (facility, an Echo near)',
  n_freq_jam: 'Tutorial `jam` tip (boss: near a node console or 30 s in)',
  n_hide_02: 'Hiding.js: an Echo close while hidden (40 s cooldown)',
  n_hide_03: 'Hiding.js: holding breath while an Echo passes',
  n_hide_04: 'Hiding.js: the Echo has gone (60 s cooldown)',
  n_noise_03: 'NoiseSystem: loud noise heard by an Echo (35 s cooldown, random of 3)',
  n_qte_03: 'QTE.js: a grab lasting over 1.1 s',
  n_hook_mara: 'not called (C2 cold open)',
  n_cs_open_mara: 'not called (C2 OPENING)',
  fa_mara_05: 'not called',
  f_mara_lock: 'not called',
  '(text) ...Dad?... [static]': 'ForestScene hood radio fragments before the pickup (text only, no voice)',
};

const fate = (id) => {
  if (CUT.has(id)) return '**cut**';
  if (SHORT[id]) return `kept, **shortened** to “${SHORT[id].text}”`;
  const p = PRIORITY[id];
  if (p === 'STORY') return 'kept';
  if (p === 'HELP') {
    if (BOSS_MARA.has(id)) return 'boss: once, if the player shoots a covered crystal / gets the tip';
    if (id.startsWith('hint_')) return 'stuck 20 s on the puzzle; waits out the 45 s gap';
    const h = HELP[id] ?? {};
    return `key prompt only; voiced once after 2 fails${h.stuck ? ` or ${h.stuck} s stuck` : ''}`;
  }
  return 'gated: 45 s gap, not while hiding / hunted';
};

const count = (run, id) => run.filter((l) => l.id === id && !l.gated).length;
const mara = Object.keys(TRIGGER).filter((id) => id.startsWith('(') || DIALOGUE[id]?.speaker === 'MARA');
const rows = mara.map((id) => {
  const text = DIALOGUE[id]?.text ?? '...Dad?... [static]';
  const b = id.startsWith('(') ? runs.before.filter((l) => !l.id && l.speaker === 'MARA').length : count(runs.before, id);
  const a = id.startsWith('(') ? runs.after.filter((l) => !l.id && l.speaker === 'MARA' && !l.gated).length : count(runs.after, id);
  return `| \`${id}\` | ${PRIORITY[id] ?? 'FLAVOUR'} | ${TRIGGER[id]} | ${text.replace(/\|/g, '/')} | ${fate(id)} | ${b} → ${a} |`;
});

const who = (run, sp) => run.filter((l) => l.speaker === sp && !l.gated).length;
const st = (run) => run.filter((l) => l.speaker === 'ELIAS' && !l.gated && l.id && (l.id.startsWith('st_') || PRIORITY[l.id] === 'FLAVOUR')).length;
const byScene = (run, sp) => ['forest', 'facility', 'tunnel', 'reactor'].map((s) => `${s} ${run.filter((l) => l.speaker === sp && !l.gated && l.scene === s).length}`).join(', ');
const gaps = (run, story) => {
  const t = run.filter((l) => l.speaker === 'MARA' && !l.gated);
  let n = 0;
  for (let i = 1; i < t.length; i++) if (t[i].t - t[i - 1].t < 45 && (story || PRIORITY[t[i].id] !== 'STORY')) n++;
  return n;
};
const pr = (p) => mara.filter((id) => (PRIORITY[id] ?? 'FLAVOUR') === p && !id.startsWith('(')).length;

const md = [
  '# Mara lines: where they play, and the cut ("Mara talks less")',
  '',
  'Every MARA and ELIAS play call now goes through `src/systems/DialogueDirector.js` (called from `DialogueSystem.say`); the priorities, cuts and shortenings live in `src/data/linePriority.js`. Voice files and line ids are unchanged; signal memories (`m_*`, player-triggered) and cutscene lines are not gated.',
  '',
  '## Rules',
  '- **STORY** always plays. Long ones stop at a sentence end (same voice file, stopped in a pause).',
  '- **HELP** is a key prompt on screen. Mara only says it if the player is stuck: two fails (hurt, grabbed, spotted, or the same tip asked for again) or N s without doing it. Once per run, and only in a quiet moment.',
  '- **FLAVOUR**: never within 45 s of another Mara line, never while hiding, grabbed or hunted (an Echo in detect/chase/attack/grab).',
  '- **Boss**: at most 3 Mara lines in the whole fight: the intro (`b_mara_01`), "wait for the glow" once (`n_boss_crystal_03`), phase 2 (`b_mara_02`).',
  '- **Elias**: self-talk trimmed to 10 of 15 lines; his FLAVOUR lines 30 s apart and never while hiding. Grab effort grunts play.',
  '- A dropped line still runs its onStart/onEnd callbacks (objectives, the radio coming down, the choice prompt) and emits `dialogue:gated`.',
  '',
  `## Counts (bot fullrun, \`FR_TAG=before|after npm run test:fullrun\`)`,
  '',
  `| | before | after |`,
  `|---|---|---|`,
  `| **Mara lines heard** | **${who(runs.before, 'MARA')}** | **${who(runs.after, 'MARA')}** |`,
  `| Mara per scene | ${byScene(runs.before, 'MARA')} | ${byScene(runs.after, 'MARA')} |`,
  `| Mara lines < 45 s after the previous one (any) | ${gaps(runs.before, true)} | ${gaps(runs.after, true)} |`,
  `| …of them not STORY (the rule: must be 0) | ${gaps(runs.before)} | ${gaps(runs.after)} |`,
  `| Elias lines heard | ${who(runs.before, 'ELIAS')} | ${who(runs.after, 'ELIAS')} |`,
  `| Elias self-talk / flavour heard | ${st(runs.before)} | ${st(runs.after)} |`,
  `| lines held back by the gate | – | ${runs.after.filter((l) => l.gated).length} |`,
  '',
  'The fullrun bot skips cutscenes (`?smoke`), so the cutscene lines (cold open, OPENING, HEART, CHOICE, endings: 9 Mara lines, unchanged) come on top of both counts. HELP lines show up only when the bot fails twice (hurt, grabbed, spotted), so a careful player hears fewer; a struggling one hears each tip at most once.',
  '',
  `## Every Mara line (${mara.length - 1} ids + the text-only radio fragment): STORY ${pr('STORY')}, HELP ${pr('HELP')}, FLAVOUR ${pr('FLAVOUR')}; ${mara.filter((id) => CUT.has(id)).length} cut`,
  '',
  '| id | priority | trigger | line | now | fullrun before → after |',
  '|---|---|---|---|---|---|',
  ...rows,
  '',
  '## Elias cuts',
  '',
  ...[...CUT].filter((id) => DIALOGUE[id]?.speaker === 'ELIAS').map((id) => `- \`${id}\`: ${DIALOGUE[id].text}`),
  '',
];
writeFileSync(resolve(root, 'reports/MARA-lines.md'), md.join('\n'));
console.log(`[mara] MARA before ${who(runs.before, 'MARA')} → after ${who(runs.after, 'MARA')}; ELIAS ${who(runs.before, 'ELIAS')} → ${who(runs.after, 'ELIAS')}`);
