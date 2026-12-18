// test:gate — the DialogueDirector rules ("Mara talks less", src/data/linePriority.js), in the real game:
// cut lines never play (callbacks still run), Mara FLAVOUR 45 s apart and quiet while hiding / hunted,
// STORY always plays (long ones stop at a sentence end), HELP only after two fails and once,
// the boss fight allows 3 Mara lines, Elias FLAVOUR 30 s apart, cutscene lines pass untouched.
import { chromium } from 'playwright';
import { preview } from 'vite';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { startRadioBot } from './lib/radioBot.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const server = await preview({ root, preview: { port: 4197, strictPort: false, open: false }, logLevel: 'warn' });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
startRadioBot(page); // F1: V when Mara has a line
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const fails = [];
const check = (ok, msg) => {
  console.log(`[gate] ${ok ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!ok) fails.push(msg);
};

try {
  await page.goto(server.resolvedUrls.local[0] + '?smoke');
  await page.waitForFunction(() => window.__game?.state === 'playing', null, { timeout: 90_000 });
  const r = await page.evaluate(async () => {
    const g = window.__game;
    const d = g.dialogue;
    const dir = d.director;
    const out = {};
    const said = [];
    window.__events.on('dialogue:line', (l) => said.push(l.id));
    const reset = () => {
      d.clear();
      dir.reset();
      said.length = 0;
    };
    const at = (t) => (g.playTime = t);
    const flush = () => new Promise((r) => setTimeout(r, 30));
    g.enemies.list.length = 0;

    // 1. cut line: never plays, onEnd still runs
    reset();
    let ended = false;
    d.play('f_mara_guard', { onEnd: () => (ended = true) });
    await flush();
    out.cut = { said: said.includes('f_mara_guard'), ended };

    // 2. FLAVOUR cooldown: 45 s after a Mara line
    reset();
    at(1000);
    d.play('c2_mara_close'); // STORY
    at(1010);
    d.play('fa_mara_power');
    const early = said.includes('fa_mara_power') || d.queue.some((l) => l.id === 'fa_mara_power');
    d.clear();
    at(1050);
    d.play('fa_mara_power');
    out.cooldown = { early, late: d.current?.id === 'fa_mara_power' || d.queue.some((l) => l.id === 'fa_mara_power') };

    // 3. quiet while hiding, except STORY
    reset();
    at(2000);
    const hid = g.hiding;
    const was = Object.getOwnPropertyDescriptor(hid, 'hidden');
    Object.defineProperty(hid, 'hidden', { value: true, configurable: true });
    d.play('n_hide_04');
    const flavour = !!(d.current || d.queue.length);
    d.play('t_mara_01');
    const story = d.current?.id === 't_mara_01' || d.queue.some((l) => l.id === 't_mara_01');
    if (was) Object.defineProperty(hid, 'hidden', was);
    else delete hid.hidden;
    out.hiding = { flavour, story };

    // 4. HELP: held back, said after two fails, once
    reset();
    at(3000);
    d.play('n_tip_crouch');
    const atOnce = !!(d.current || d.queue.length);
    window.__events.emit('player:damaged', { amount: 1 });
    at(3005);
    window.__events.emit('player:damaged', { amount: 1 });
    g.player.crouching = false;
    dir.update();
    const after = d.current?.id === 'n_tip_crouch' || d.queue.some((l) => l.id === 'n_tip_crouch');
    d.clear();
    at(3100);
    d.play('n_tip_crouch');
    out.help = { atOnce, after, again: !!(d.current || d.queue.length) };

    // 5. boss: 3 Mara lines in the fight
    reset();
    at(4000);
    window.__events.emit('boss:start');
    for (const id of ['b_mara_01', 'r_mara_boss', 'n_boss_crystal_01', 'n_boss_crystal_03', 'n_boss_crystal_03', 'n_boss_crystal_02', 'b_mara_02', 'n_boss_crystal_last', 'n_tip_crouch']) d.play(id);
    out.boss = [d.current?.id, ...d.queue.map((l) => l.id)].filter((x) => x && x.includes('mara') || x?.startsWith('n_boss'));
    window.__events.emit('boss:end');

    // 6. STORY shortened at a sentence end
    reset();
    d.play('f_mara_01');
    out.short = { text: d.current?.text, end: d.current?.end };

    // 7. Elias FLAVOUR 30 s apart
    reset();
    at(5000);
    d.play('st_echo');
    d.clear();
    at(5010);
    d.play('st_lost');
    out.elias = !!(d.current || d.queue.length);

    // 8. cutscene lines pass untouched (even cut ones)
    reset();
    const cs = g.cutscenes;
    const desc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(cs), 'active');
    Object.defineProperty(cs, 'active', { get: () => true, configurable: true });
    d.play('n_boss_crystal_02');
    out.cutscene = d.current?.id === 'n_boss_crystal_02';
    delete cs.active;
    void desc;
    reset();
    return out;
  });
  check(!r.cut.said && r.cut.ended, 'cut line never plays, its onEnd still runs');
  check(!r.cooldown.early && r.cooldown.late, 'Mara FLAVOUR: dropped 10 s after a Mara line, plays 50 s after');
  check(!r.hiding.flavour && r.hiding.story, 'while hiding: FLAVOUR dropped, STORY plays');
  check(!r.help.atOnce && r.help.after && !r.help.again, 'HELP: silent at the tip, said after two fails, never twice');
  check(r.boss.length === 3 && r.boss.join() === 'b_mara_01,n_boss_crystal_03,b_mara_02', `boss: 3 Mara lines (${r.boss.join(', ')})`);
  check(r.short.end === 3.75 && /shut it down\.$/.test(r.short.text), `long STORY line stops at a sentence end ("${r.short.text}")`);
  check(!r.elias, 'Elias FLAVOUR: dropped 10 s after another');
  check(r.cutscene, 'cutscene lines pass the gate untouched');
  check(!errors.length, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
} catch (err) {
  fails.push(String(err));
  console.error(err);
} finally {
  await browser.close();
  await server.httpServer.close();
}
console.log(fails.length ? `[gate] FAILED ${fails.length}` : '[gate] PASSED');
process.exit(fails.length ? 1 : 0);
