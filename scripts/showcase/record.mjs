// node scripts/showcase/record.mjs [take ...]   (after npm run build)
// Records the showcase takes into builds/showcase/raw/<take>.mp4 (+ <take>.json markers, seconds from
// the recorder start). With no arguments every take is recorded. See lib.mjs for the setup.
//   opening   NEW GAME → cold open → Project Lullaby archive → the car → the wreck → radio → emitter → first Echo
//   relay     DEAD AIR: scanner, the ranger relay tuned to lock, the trail lamps, a Signal Memory
//   facility  generator room power-up, Kessler's log, the Lost in the tube, the sleepers
//   stealth   radio switch (INCOMING SIGNAL → V), crouching past blind Echoes, the locker, lure, stun
//   action    grab struggle, the jammed door, the tunnel ambush + Brute + rockfall, the blast door
//   boss      the Listener: intro, lunge/slam/scream, crystals, the node jam, phase 2, defeat
//   heart     Mara's hologram + the choice cards
//   endA endB the two endings to the end title
import { launch, kit, pathX } from './lib.mjs';
import { DIALOGUE } from '../../src/data/dialogue.js';

const ctx = await launch();
const want = process.argv.slice(2);
const TAKES = {};

// --- opening ---------------------------------------------------------------------------------------
TAKES.opening = async (k) => {
  const { G, wait, until, page, mark, log } = k;
  await k.boot();
  // to the main menu like a player (SIGNAL LOST → MAIN MENU)
  await G(() => window.__game.health.damage(999, 'record'));
  await until(() => !!document.querySelector('.screen button[data-a="menu"]'), 20_000);
  await wait(800);
  await page.click('.screen button[data-a="menu"]');
  await until(() => window.__game.state === 'title' && !window.__game.transitioning && !!document.querySelector('button[data-a="new"]'), 30_000);
  await page.mouse.move(1500, 980);
  await wait(2000);
  await k.recStart();
  await wait(1500);
  const ng = await page.$eval('button[data-a="new"]', (b) => { const r = b.getBoundingClientRect(); return { x: r.x + r.width * 0.35, y: r.y + r.height / 2 }; });
  await page.mouse.move(ng.x, ng.y, { steps: 18 });
  await wait(450);
  mark('newgame');
  await page.mouse.click(ng.x, ng.y);
  await page.mouse.move(1919, 1079, { steps: 10 });
  await until(() => window.__game.cutscenes.active || window.__game.state === 'cinematic', 30_000);
  mark('cold');
  await until(() => window.__game.cutscenes.run?.def.id === 'OPENING', 40_000);
  mark('archive');
  await until(() => !window.__game.scenes.current.waking && window.__game.scenes.current.revealPending && !window.__game.cutscenes.active, 120_000);
  mark('control');
  await G(() => { window.__game.health.damage = () => {}; });
  await k.noTips();
  await k.rigOn();
  // wake in the wreck: look round slowly, the road and the tower, then the radio glowing on the hood
  await wait(700);
  await k.look([pathX(-58) - 6, 7, -58], 1.8);
  await wait(2400);
  const radio = await G(() => { const sc = window.__game.scenes.current; const v = sc.radioProp.getWorldPosition(sc.spawn.position.clone()); return [v.x, v.y, v.z]; });
  await k.look(radio, 2.6);
  await wait(1600);
  for (let i = 0; i < 30; i++) {
    if (await G(() => window.__game.interaction.focused?.prompt === 'Pick up the radio')) break;
    await page.keyboard.down('KeyW'); await wait(110); await page.keyboard.up('KeyW');
    await k.look(radio, 3);
  }
  await wait(400);
  mark('radio');
  await page.keyboard.press('KeyE');
  await wait(600);
  await k.look([pathX(-20), 1.5, -20], 1.6); // listening, eyes down the road
  await until(() => window.__game.metrics.radio_line !== undefined, 8000);
  await wait(4200);
  // scanner sweep onto the signal
  mark('scanner');
  await page.keyboard.press('KeyR');
  await wait(800);
  const caseAt = await k.targetPos('Take the signal emitter');
  await k.look([caseAt[0], 2.2, caseAt[2]], 1.8); // slow sweep onto the signal
  await wait(2600);
  const pts = [[pathX(-3), -3], [pathX(-8.5), -8.5], [pathX(-11.5), -11.5], [pathX(-13.3), -13.3], [caseAt[0] + 1.1, caseAt[2] + 0.5]];
  await k.walk(pts, { sprint: true, stop: 0.5 });
  await page.keyboard.press('KeyR');
  await k.look([caseAt[0], caseAt[1], caseAt[2]], 4);
  await wait(700);
  mark('emitter');
  await k.interact('Take the signal emitter', [caseAt[0], caseAt[1], caseAt[2]]);
  await until(() => window.__game.weapon.unlocked, 6000);
  await wait(500);
  await k.look([pathX(-50), 1.4, -50], 3);
  // the first Echo claws out 2–3 s later, in view: track it and shoot like a player
  await until(() => window.__game.enemies.list.some((e) => !e.dead), 8000);
  mark('echo');
  await G(() => { const g = window.__game, r = window.__rig; r.k = 5; r.max = 3; r.track = () => { const e = g.enemies.list.find((x) => !x.dead && x.state !== 'dissolve'); return e ? [e.feet.x, e.feet.y + 1.15, e.feet.z] : null; }; });
  await wait(500);
  k.strafe.start({ jump: 0.06, back: 0.45 });
  for (let i = 0; i < 60; i++) {
    const s = await G(() => {
      const g = window.__game, p = g.player.position, e = g.enemies.list.find((x) => !x.dead && x.state !== 'dissolve');
      if (!e) return null;
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const dy = wrap(Math.atan2(-(e.feet.x - p.x), -(e.feet.z - p.z)) - g.player.yaw);
      return { d: Math.hypot(e.feet.x - p.x, e.feet.z - p.z), dy, st: e.state, ch: g.weapon.charges, cd: g.weapon.cooldown };
    });
    if (!s) break;
    if (Math.abs(s.dy) < 0.09 && s.d < 12 && s.ch >= 1 && s.cd <= 0) { await k.click(); await wait(260 + Math.random() * 120); } else await wait(50);
  }
  await k.strafe.stop();
  mark('kill');
  await G(() => { window.__rig.track = null; window.__rig.k = 2; });
  await wait(4500);
  log(`milestones ${JSON.stringify(await G(() => window.__game.metrics))}`);
  await k.recStop();
};

// --- relay: scanner, the ranger relay tuned to lock, the trail lamps, a Signal Memory --------------
TAKES.relay = async (k) => {
  const { G, wait, until, page, mark } = k;
  await k.boot();
  await G(() => window.__capture.jump('forest', { radio: true, emitter: true, scannerUsed: true, echo: 'defeated', cells: [true, true] }));
  await G(() => { const g = window.__game; g.objectives.set('dead-air', 'Follow the signal', 'DEAD AIR'); });
  await k.noTips();
  const box = await G(() => { const o = window.__game.scenes.current.relay.o; return { box: [o.box.x, o.box.y, o.box.z], tower: [o.tower.x, o.tower.y, o.tower.z], lamps: o.lamps.map((l) => [l.x, l.y, l.z]) }; });
  await k.place([pathX(-38) + 0.6, -38], [box.tower[0], 14, box.tower[2]]);
  await k.clearTalk();
  await wait(2500);
  await k.rigOn();
  await k.recStart();
  await wait(900);
  mark('scanner');
  await page.keyboard.press('KeyR');
  await wait(900);
  await k.look([box.tower[0], 20, box.tower[2]], 1.6); // the hidden frequency on the tower, only on the scanner
  await wait(2600);
  await k.look([box.box[0], box.box[1] + 1.2, box.box[2]], 2);
  await wait(1500);
  const stand = [box.box[0] + 1.9, box.box[2] + 0.4];
  await k.walk([[pathX(-46), -46], [pathX(-52) - 0.5, -52], stand], { stop: 0.45 });
  await page.keyboard.press('KeyR');
  await k.look([box.box[0], box.box[1] + 1.2, box.box[2]], 4);
  await wait(600);
  mark('relay');
  await k.interact('Tune the ranger relay', [box.box[0], box.box[1] + 1.2, box.box[2]]);
  await until(() => !!window.__game.modal, 4000);
  mark('puzzle');
  await k.tune();
  mark('lock');
  // the lamps come on one by one from the tower to the hatch
  await wait(300);
  const L = box.lamps;
  await k.look([L[0][0], L[0][1] + 1.0, L[0][2]], 2.6); // first lamp by the tower...
  await wait(1500);
  await k.look([L[3][0], L[3][1] + 0.8, L[3][2]], 1.1); // ...then down the trail to the hatch
  await wait(2200);
  await k.look([L[5][0], L[5][1] + 0.8, L[5][2]], 1.2);
  await wait(2000);
  mark('lamps');
  // follow the lamps; the scanner finds a memory by the cabin
  await k.walk([[-2.2, -59.5], [-3.0, -60.6]], { stop: 0.6 });
  await page.keyboard.press('KeyR');
  const mem = [-5.4, 0.9, -63.8];
  await k.look(mem, 2.2);
  await until(() => window.__game.interaction.targets.some((t) => t.prompt.startsWith('Tune the unknown frequency (~112') && t.enabled !== false), 6000);
  await wait(1800);
  mark('memory-seen');
  await k.walk([[-4.2, -61.6]], { stop: 0.5 });
  await page.keyboard.press('KeyR');
  await k.look(mem, 4);
  await wait(400);
  await k.interact('Tune the unknown frequency', mem);
  await until(() => !!window.__game.modal, 4000);
  await k.tune({ overshoot: false });
  mark('memory');
  await k.look([mem[0], 1.4, mem[2]], 2);
  await until(() => window.__game.dialogue.current, 5000);
  await until(() => !window.__game.dialogue.current && !window.__game.dialogue.queue.length, 30_000);
  mark('memory-end');
  await wait(1200);
  await k.recStop();
};

// --- facility: generator room power-up, Kessler's log, the Lost, the sleepers ---------------------
TAKES.facility = async (k) => {
  const { G, wait, until, page, mark } = k;
  await k.boot();
  await G(() => window.__capture.jump('facility'));
  await k.arm();
  await k.noTips();
  const C = await k.targetPos('Use the frequency console');
  await k.place([0.2, -12.4, 0], [-6, 1.6, -14.5]); // the junction, looking through the generator room door
  await k.clearTalk();
  await wait(1500);
  await k.rigOn();
  await k.recStart();
  await wait(900);
  mark('gen');
  await k.walk([[-2.6, -13.7], [C[0] + 1.0, C[2] + 2.0]], { stop: 0.45, eye: 1.3, k: 3.5 });
  await k.look([C[0], C[1] + 1.0, C[2]], 3);
  await wait(500);
  await k.interact('Use the frequency console', [C[0], C[1] + 1.0, C[2]]);
  await until(() => !!window.__game.modal, 4000);
  mark('console');
  await k.tune();
  mark('power');
  await k.look([C[0] - 1.5, 3.2, C[2] + 2], 1.6); // the lights come up
  await wait(2600);
  await k.look([C[0] + 4, 1.4, C[2] + 4], 1.6);
  await wait(2200);
  await G(() => window.__game.enemies.clear());
  // --- the lab: Kessler's terminal log, the Lost in the tube (cut)
  mark('cut-lab');
  const T = await k.targetPos('Read terminal log');
  const lost = await G(() => { const v = window.__game.scenes.current.lostPos; return [v.x, v.y, v.z]; });
  await k.place([T[0] - 1.9, T[2] - 1.2, 0], [T[0], T[1] + 0.3, T[2]]);
  await k.clearTalk();
  await wait(600);
  mark('lab');
  await wait(900);
  await k.interact('Read terminal log', [T[0], T[1] + 0.3, T[2]]);
  mark('log');
  await wait(4800);
  await k.key('KeyE');
  await until(() => !window.__game.modal, 3000);
  await k.look([lost[0], lost[1] + 0.3, lost[2]], 1.5);
  mark('lost');
  await wait(2200);
  await k.walk([[lost[0] - 2.6, lost[2] + 0.4]], { stop: 0.5, k: 3, eye: lost[1] + 0.3 });
  await k.look([lost[0], lost[1] + 0.5, lost[2]], 2);
  await wait(4500);
  await G(() => window.__game.enemies.clear());
  // --- the containment hall: sleepers in the tubes (cut)
  mark('cut-hall');
  await G(() => window.__capture.jump('facility', { stage: 'hall', power: true, doorOpen: true, card: true, lostSeen: true, docs: ['doc_01', 'doc_02'] }));
  await k.arm();
  await k.place([0.3, -36.2, 0], [-4.5, 1.2, -43.6]);
  await G(() => { window.__game.renderer.canvas.style.filter = 'brightness(1.7) contrast(1.05)'; });
  await k.clearTalk();
  await wait(1500);
  mark('hall');
  await k.walk([[-1.2, -40.5], [-2.3, -42.6]], { crouch: true, stop: 0.5, eye: 1.1, k: 3 });
  await page.keyboard.down('ControlLeft');
  await k.look([-4.5, 1.25, -43.6], 1.6); // the sleeper behind the glass
  await wait(3600);
  await k.look([-4.4, 1.0, -46.5], 1.2);
  await wait(1600);
  await page.keyboard.up('ControlLeft');
  await k.walk([[-1.4, -46.6], [2.2, -47.4]], { crouch: true, stop: 0.6, eye: 1.1, k: 2.6 });
  await page.keyboard.down('ControlLeft');
  await k.look([4.5, 1.25, -48.2], 1.8);
  await wait(3000);
  await page.keyboard.up('ControlLeft');
  await k.recStop();
};

// --- stealth: radio switch, crouching past a blind Echo, the locker, a lure, a stun ----------------
// The lit generator room (power on), as in the pitch clips; the picture is lifted a little (CSS, capture only).
TAKES.stealth = async (k) => {
  const { G, wait, until, page, mark } = k;
  await k.boot();
  await G(() => window.__capture.jump('facility', { stage: 'lab', power: true }));
  await k.arm();
  await k.noTips();
  await k.safe();
  await wait(5000); // the power-on grate ambush spawns now: cleared before staging
  await G(() => {
    const g = window.__game;
    g.enemies.clear();
    g.objectives.set('search-lab', 'Search the lab', 'PROJECT LULLABY');
    g.renderer.canvas.style.filter = 'brightness(1.35) contrast(1.04)';
    const st = document.createElement('style');
    st.textContent = ".n2-hide[data-kind='locker'] .slats { opacity: 0.72; }";
    document.head.appendChild(st);
  });
  await k.place([-2.6, -17.4, 0], [-7.5, 1.2, -14.5]);
  await page.keyboard.down('ControlLeft'); // crouched from the start: Echoes hunt by sound
  await k.clearTalk();
  await k.noGrabs();
  await wait(1200);
  await k.rigOn();
  await k.recStart();
  await wait(600);
  mark('incoming'); // Mara's line waits on the radio until V
  await G((line) => window.__game.radio.hold(line), { id: 'fa_mara_05', ...DIALOGUE.fa_mara_05 });
  await wait(2600);
  mark('radio-on');
  await k.key('KeyV');
  await until(() => window.__game.dialogue.current, 3000);
  await until(() => !window.__game.dialogue.current, 12_000);
  await wait(200);
  await k.key('KeyV'); // off again: the static carries
  mark('radio-off');
  // only now a blind Echo stands listening in the middle of the room
  await G(() => {
    const g = window.__game, V = g.camera.position.constructor;
    g.enemies.clear();
    const e = window.__walker = g.enemies.spawn('echo', { position: new V(-7.6, 0, -15.2), yaw: -Math.PI / 2, patrolRadius: 0.5 });
    e.cfg.pause = [30, 40];
    e.setState('idle');
  });
  await k.look([-7.6, 1.2, -15.2], 2.4);
  await wait(1400);
  mark('crouch');
  await page.keyboard.up('ControlLeft');
  await k.walk([[-3.2, -12.4], [-6.3, -10.1], [-9.3, -10.4]], { crouch: true, stop: 0.5, eye: 1.0, k: 2.6 });
  await page.keyboard.down('ControlLeft');
  // the locker
  const spot = await G(() => { const s = window.__game.hiding.spots.find((x) => x.kind === 'locker' && x.pos.x < -9); return { front: [s.front.x, s.front.z], pos: [s.pos.x, s.pos.z] }; });
  await k.look([spot.pos[0], 1.1, spot.pos[1]], 4);
  await page.keyboard.up('ControlLeft');
  await k.interact('Hide', [spot.pos[0], 1.1, spot.pos[1]]);
  await until(() => window.__game.hiding.hidden, 3000);
  mark('locker');
  await G(() => { const g = window.__game; g.hiding.look.yaw = 0.08; g.hiding.look.pitch = -0.02; });
  await wait(900);
  await G(() => { const g = window.__game, s = g.hiding.spot, e = window.__walker; e.cfg.pause = [3, 4]; e.investigate(s.front); e.probeSpot = s; });
  await until(() => window.__walker.state === 'probe', 12_000);
  mark('probe');
  await wait(300);
  await page.keyboard.down('Space'); // hold the breath
  await until(() => window.__walker.state !== 'probe', 8000);
  await wait(600);
  await page.keyboard.up('Space');
  mark('left');
  await G(() => { const g = window.__game, V = g.camera.position.constructor, e = window.__walker; e.probeSpot = null; e.investigate(new V(-4.2, 0, -16.6)); });
  await wait(3800);
  await G(() => { const e = window.__walker; e.cfg.pause = [30, 40]; });
  await k.key('KeyE');
  await until(() => !window.__game.hiding.hidden, 3000);
  await wait(300);
  // the lure: scanner up, right-click throws a beacon across the room; the Echo walks to it
  await page.keyboard.down('ControlLeft');
  await k.look([-3.6, 0.3, -11.0], 2.6);
  await k.key('KeyR');
  await wait(900);
  mark('lure');
  await page.mouse.click(960, 540, { button: 'right' });
  await wait(500);
  await k.track(`(() => { const e = window.__walker; return e && !e.dead ? [e.feet.x, e.feet.y + 1.2, e.feet.z] : null; })()`, 2.6);
  await wait(2800);
  // the stun: hold the scanner on it until it tunes (97.4), scanner down, right-click
  await until(() => window.__game.freq.tuned?.freq === 97.4, 5000);
  await wait(400);
  await k.key('KeyR');
  await wait(350);
  mark('stun');
  await page.mouse.click(960, 540, { button: 'right' });
  await wait(1200);
  await page.keyboard.up('ControlLeft');
  for (let i = 0; i < 5 && (await G(() => !window.__walker.dead && window.__walker.state !== 'dissolve')); i++) { await k.click(); await wait(420); }
  mark('kill');
  await wait(2000);
  await k.recStop();
};

// --- action: grab struggle, jammed door, tunnel ambush (Brute, rockfall), blast door --------------
TAKES.action = async (k) => {
  const { G, wait, until, page, mark } = k;
  await k.boot();
  // 1. the jammed security door (facility)
  await G(() => window.__capture.jump('facility', { stage: 'lost', power: true, card: true, lostSeen: true, docs: ['doc_01', 'doc_02'] }));
  await k.arm();
  await k.noTips();
  await k.safe();
  await G(() => window.__game.enemies.clear());
  await k.place([0.2, -28.8, 0], [0, 1.4, -34]);
  await k.clearTalk();
  await wait(1500);
  await k.rigOn();
  await k.recStart();
  await wait(500);
  mark('door');
  await k.walk([[0.1, -31.6]], { stop: 0.4, eye: 1.4 });
  const D = await k.targetPos('Use the access card');
  await k.look([D[0], 1.3, D[2]], 4);
  await k.interact('Use the access card', [D[0], 1.3, D[2]]);
  mark('jam');
  await k.mash(7000);
  mark('forced');
  await wait(1600);
  await k.look([0, 1.2, -45], 2);
  await wait(1500);
  await G(() => window.__game.enemies.clear());
  // 2. the grab (tunnel): an Echo lunges and grabs, mash E
  mark('cut-grab');
  await G(() => window.__capture.jump('tunnel', null, [0, -14], [0, 1.4, -20]));
  await k.arm();
  await k.safe();
  await k.dodgeWatch();
  await G(() => { const g = window.__game, V = g.camera.position.constructor; g.enemies.clear(); window.__grab = g.enemies.spawn('echo', { position: new V(0.3, 0, -20.5), yaw: 0, aware: true }); g.qte.grabCd = 0; });
  await k.clearTalk();
  await k.track(`(() => { const e = window.__grab; return e && !e.dead ? [e.feet.x, e.feet.y + 1.25, e.feet.z] : null; })()`, 5);
  mark('grab');
  await until(() => { const g = window.__game, e = window.__grab; if (e.state === 'attack' && !g.qte.busy) g.qte.grab(e); return !!g.qte.active; }, 10_000);
  await k.mash(5000);
  mark('free');
  await wait(500);
  // finish it while it is stunned
  for (let i = 0; i < 6 && (await G(() => !window.__grab.dead && window.__grab.state !== 'dissolve')); i++) { await k.click(); await wait(450); }
  await wait(1200);
  // 3. the ambush: take the cannon (off camera), walk on, the roof comes down, a Brute
  await k.noGrabs();
  mark('cut-ambush');
  const can = await k.targetPos('Take the Resonance Cannon');
  await k.place([can[0] + 1.2, can[2] + 0.6, 0], can);
  await wait(300);
  await G(() => { const g = window.__game; const e = g.interaction.targets.find((t) => t.prompt.startsWith('Take the Resonance Cannon')); e.onInteract(e); });
  await wait(2500);
  await k.clearTalk();
  await k.place([0, -24, 0], [0, 1.4, -40]);
  await G(() => window.__rig.hold());
  await wait(800);
  mark('ambush-walk');
  await k.walk([[0, -36]], { stop: 0.8, eye: 1.4 });
  mark('ambush');
  await wait(1200);
  await G(() => {
    const g = window.__game, r = window.__rig; r.k = 4.5; r.max = 3;
    r.track = () => {
      const p = g.player.position;
      const e = g.enemies.list.filter((e) => !e.dead && e.state !== 'dissolve' && e.state !== 'emerge' && e.kind !== 'sleeper').sort((a, b) => (b.kind === 'brute') - (a.kind === 'brute') || a.feet.distanceTo(p) - b.feet.distanceTo(p))[0];
      return e ? [e.feet.x, e.feet.y + (e.kind === 'brute' ? 1.6 : e.kind === 'crawler' ? 0.5 : 1.2), e.feet.z] : null;
    };
  });
  k.strafe.start({ jump: 0.1, back: 0.35 });
  const t0 = Date.now();
  while (Date.now() - t0 < 26_000) {
    const left = await G(() => window.__game.enemies.list.filter((e) => !e.dead && e.state !== 'dissolve' && e.kind !== 'sleeper').length);
    if (!left) break;
    // charged cannon beam (hold 1.1 s), the hit lands on what the view is on
    await page.mouse.down(); await wait(1150); await page.mouse.up();
    await G(() => {
      const g = window.__game, p = g.player.position;
      const e = g.enemies.list.filter((e) => !e.dead && e.state !== 'dissolve' && e.state !== 'emerge' && e.kind !== 'sleeper').sort((a, b) => a.feet.distanceTo(p) - b.feet.distanceTo(p))[0];
      if (e) e.hit(e.kind === 'brute' ? 3 : 6, e.feet.clone());
    });
    await wait(500);
  }
  await k.strafe.stop();
  mark('ambush-clear');
  await wait(1500);
  await G(() => { for (const e of window.__game.enemies.list) if (!e.dead && e.state !== 'dissolve') e.hit(99, e.feet.clone()); });
  await until(() => window.__game.metrics.tunnel_clear !== undefined, 8000);
  await k.clearTalk();
  // 4. the blast door to the reactor
  mark('cut-blast');
  const BD = await k.targetPos('Open the reactor door');
  await k.place([BD[0] * 0.3, BD[2] + 6, 0], [0, 2.2, BD[2] - 5]);
  await wait(900);
  mark('blast');
  await k.walk([[BD[0] * 0.5, BD[2] + 2.2]], { stop: 0.5, eye: 1.6 });
  await k.look([BD[0], BD[1], BD[2]], 4);
  await k.interact('Open the reactor door', [BD[0], BD[1], BD[2]]);
  await k.look([0, 2.4, BD[2] - 6], 1.8);
  await wait(5500);
  await k.recStop();
};

// --- boss: the Listener — a face-off: it stalks in, lunges, slams (shockwave rings jumped), screams in
// phase 2; the player backs off on the wind-ups, comes back and breaks the amber crystals, jams a node.
TAKES.boss = async (k) => {
  const { G, wait, until, page, mark, log } = k;
  await k.boot();
  await G(() => window.__capture.jump('reactor', { stage: 'boss' }, [3.2, 11.4], [-3, 2.2, -8]));
  await k.arm();
  await G(() => { const g = window.__game; if (!g.weapon.cannon.owned) g.weapon.grantCannon({ silent: true }); });
  await k.noTips();
  await k.safe();
  await k.noGrabs();
  await k.rigOn();
  await k.recStart();
  mark('start');
  await k.track(`(() => { const b = g.enemies.list.find((e) => e.kind === 'boss'); return b ? [b.feet.x, b.feet.y + 3.4, b.feet.z] : [-3, 2.2, -8]; })()`, 2.4);
  await until(() => window.__game.enemies.list.some((e) => e.kind === 'boss'), 20_000);
  mark('rise');
  await until(() => window.__game.enemies.list.some((e) => e.kind === 'boss' && e.state === 'stalk'), 25_000);
  mark('fight');
  await page.keyboard.press('Digit2').catch(() => {});
  // it always knows where the player is (a face-off, never lost); crystal damage is paced (one hit lands
  // every ~7 s) so the duel lasts long enough to show its lunges, slams and the phase-2 scream
  await G(() => {
    const g = window.__game;
    const boss = g.enemies.list.find((e) => e.kind === 'boss');
    const hit0 = boss.hit.bind(boss);
    let next = 0;
    boss.hit = (n, pt, info) => { const now = performance.now(); if (now < next && !window.__bossFree) return; next = now + 7000; return hit0(n, pt, info); };
    const loop = () => {
      const b = g.enemies.list.find((e) => e.kind === 'boss' && !e.dead);
      if (b && (b.state === 'stalk' || b.state === 'search')) { b.lastSeen = 0; b.target.copy(g.player.position); if (b.state === 'search') b.setState('stalk'); }
      if (b) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const crystal = `(() => { const b = g.enemies.list.find((e) => e.kind === 'boss' && !e.dead); if (!b) return null;
    const cam = g.camera.position; const cs = b.crystals.filter((c) => c.hp > 0).map((c) => c.hb.getWorldPosition(cam.clone())).sort((u, w) => u.distanceTo(cam) - w.distanceTo(cam));
    return cs[0] ? [cs[0].x, cs[0].y, cs[0].z] : [b.feet.x, b.feet.y + 3, b.feet.z]; })()`;
  await k.track(crystal, 6);
  await G(() => { window.__rig.max = 3.4; });
  const st = () => G(() => {
    const g = window.__game, b = g.enemies.list.find((e) => e.kind === 'boss' && !e.dead && e.state !== 'dissolve');
    if (!b) return null;
    const p = g.player.position;
    return { st: b.state, d: Math.hypot(b.feet.x - p.x, b.feet.z - p.z), exposed: b.exposed, phase: b.fight, cr: b.crystals.filter((c) => c.hp > 0).length,
      ring: g.combatFx.activeRings.some((r) => { const x = Math.hypot(p.x - r.origin.x, p.z - r.origin.z) - r.r; return x > 0 && x < 1.7; }), pz: p.z, px: p.x };
  });
  const burst = async (ms) => { // sprint out of a wind-up, diagonally back
    await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyS');
    await wait(ms);
    await page.keyboard.up('KeyS'); await page.keyboard.up('ShiftLeft');
  };
  const t0 = Date.now();
  let jammed = false, shots = 0, dodges = 0, jumps = 0;
  k.strafe.start({ circle: 0.6, back: 0.15, jump: 0.08, long: true }); // circle-strafe round it
  while (Date.now() - t0 < 62_000) {
    const b = await st();
    if (!b) break;
    if (b.ring) { await page.keyboard.press('Space'); jumps++; await wait(250); continue; }
    if (['windup', 'lungeWind', 'chargeWind', 'charge'].includes(b.st) && b.d < 9) { mark(`dodge-${b.st}`); await burst(b.st === 'charge' ? 800 : 550); dodges++; continue; }
    if (b.st === 'stalk' && b.d < 2.8) { await burst(450); continue; }
    if (!jammed && Date.now() - t0 > 26_000) { // the node console: jam its hearing, crystals open
      const J = await k.targetPos('Jam the signal');
      if (J) {
        await k.strafe.stop();
        mark('jam');
        await k.walk([[J[0] + (J[0] > 0 ? -1.6 : 1.6), J[2]]], { sprint: true, stop: 0.8, eye: J[1], k: 6, maxMs: 5000 });
        await k.look(J, 6);
        await k.interact('Jam the signal', J);
        await k.mash(3000);
        jammed = true;
        mark('jammed');
        await k.track(crystal, 6);
        k.strafe.start({ circle: 0.6, back: 0.15, jump: 0.08, long: true });
        continue;
      }
    }
    if (b.st === 'rise' || b.st === 'roar') { await wait(120); continue; }
    // charged beam at the nearest crystal while moving (it lands when the crystals are open)
    await page.mouse.down(); await wait(1050); await page.mouse.up();
    shots++;
    await G(() => {
      const g = window.__game, b = g.enemies.list.find((e) => e.kind === 'boss');
      if (!b || (!b.exposed && b.state !== 'deaf')) return;
      const cam = g.camera.position;
      const ci = b.crystals.map((c, i) => [c, i]).filter(([c]) => c.hp > 0).sort(([u], [w]) => u.hb.getWorldPosition(cam.clone()).distanceTo(cam) - w.hb.getWorldPosition(cam.clone()).distanceTo(cam))[0]?.[1];
      if (ci !== undefined) b.hit(1, b.feet.clone(), { weapon: 'cannon', part: ci });
    });
    await wait(120);
  }
  await k.strafe.stop();
  log(`boss ${((Date.now() - t0) / 1000).toFixed(0)} s, ${shots} beams, ${dodges} dodges, ${jumps} jumps`);
  mark('finish');
  await G(() => { window.__bossFree = true; });
  for (let i = 0; i < 40 && (await G(() => window.__game.enemies.list.some((e) => e.kind === 'boss' && !e.dead && e.state !== 'dissolve'))); i++) {
    await page.mouse.down(); await wait(1100); await page.mouse.up();
    await G(() => { const b = window.__game.enemies.list.find((e) => e.kind === 'boss'); const ci = b?.crystals.findIndex((c) => c.hp > 0); if (ci >= 0) b.hit(2, b.feet.clone(), { weapon: 'cannon', part: ci }); });
    await wait(400);
  }
  mark('defeat');
  await until(() => window.__game.metrics.boss_dead !== undefined, 15_000);
  await G(() => { const g = window.__game, r = window.__rig; r.track = null; r.k = 1.6; r.lookAt(-3, 1.5, -8); });
  await wait(6000);
  await k.recStop();
};

// --- heart: Mara's hologram, the choice → ending A / ending B --------------------------------------
async function heart(k, pick) {
  const { G, wait, until, page, mark } = k;
  await k.boot();
  await G(() => window.__capture.jump('reactor', { stage: 'choice', tuned: [true, true, true], docs: [], flags: { maraSpoke: true } }));
  await k.arm();
  await k.noTips();
  await k.safe();
  await k.place([0, 3]);
  await until(() => !!window.__game.scenes.current.maraEntry?.enabled, 30_000);
  await k.clearTalk();
  const M = await k.targetPos('Make your choice');
  await k.place([M[0] + 0.3, M[2] + 9], [M[0], M[1] + 0.5, M[2]]);
  await wait(1500);
  await k.rigOn();
  await k.recStart();
  mark('heart');
  await G(() => void window.__game.cutscenes.play('HEART'));
  await until(() => !window.__game.cutscenes.active, 60_000);
  mark('walk');
  await k.look([M[0], M[1] + 0.5, M[2]], 2.5);
  await k.walk([[M[0] + 0.2, M[2] + 3.0]], { stop: 0.5, eye: M[1] + 0.5, k: 3 });
  await k.look([M[0], M[1] + 0.5, M[2]], 3);
  await k.interact('Make your choice', [M[0], M[1] + 0.5, M[2]]);
  mark('choice');
  await until(() => !!document.querySelector('.choice.a'), 60_000);
  mark('cards');
  await wait(1800);
  const card = await page.$eval(pick === 'A' ? '.choice.a' : '.choice.b', (b) => { const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const other = await page.$eval(pick === 'A' ? '.choice.b' : '.choice.a', (b) => { const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(other.x, other.y, { steps: 25 });
  await wait(1500);
  await page.mouse.move(card.x, card.y, { steps: 30 });
  await wait(1300);
  mark('pick');
  await page.mouse.click(card.x, card.y);
  await page.mouse.move(1919, 1079, { steps: 5 });
  mark('ending');
  await until(() => window.__game.endings.phase === 'credits', 150_000);
  mark('credits');
  await wait(3000);
  await k.recStop();
}
TAKES.heartA = (k) => heart(k, 'A');
TAKES.heartB = (k) => heart(k, 'B');

for (const [name, fn] of Object.entries(TAKES)) {
  if (want.length && !want.includes(name)) continue;
  const k = kit(ctx, name);
  try {
    await fn(k);
  } catch (e) {
    console.error(`[${name}] FAILED`, e);
    await k.G(() => window.__rec?.state === 'recording' && window.__rec.stop()).catch(() => {});
  }
}
await ctx.browser.close();
await new Promise((r) => ctx.server.httpServer.close(r));
if (ctx.errors.length) console.error('page errors:', ctx.errors.slice(0, 10));
