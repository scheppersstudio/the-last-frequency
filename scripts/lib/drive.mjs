// Keyboard/mouse driving helpers for the Playwright play-through tests (reactor.mjs).
// Everything goes through real input: arrow keys to turn, W to walk, E to use, mouse to shoot.
// Exception: in fights, turns over ~20° are a "mouse flick" (yaw set directly; headless tests have no
// pointer lock and arrow keys turn far slower than a mouse), fine aim is still done with the keys.

export function makeDriver(page, { onStuck } = {}) {
  const state = () => page.evaluate(() => {
    const g = window.__game;
    const p = g.player;
    const enemies = g.enemies.list.filter((e) => !e.dead && e.state !== 'dissolve')
      .map((e) => ({ x: e.feet.x, y: e.feet.y, z: e.feet.z, state: e.state, kind: e.kind, hits: e.hits }));
    return {
      t: g.playTime, m: g.metrics, x: p.position.x, y: p.position.y, z: p.position.z, yaw: p.yaw, pitch: p.pitch,
      hp: g.health.hp, focus: g.interaction.focused?.prompt ?? null, scene: g.scenes.currentKey,
      objective: g.objectives.current?.id, modal: !!g.modal, enemies, gstate: g.state, ck: p.crouchK,
      w: { slot: g.weapon.slot, charges: g.weapon.charges, cannon: g.weapon.cannon.owned, ammo: g.weapon.cannon.ammo, cd: g.weapon.cooldown },
    };
  });
  const until = (fn, what, timeout = 30_000) => page.waitForFunction(fn, null, { timeout, polling: 100 }).catch(() => {
    throw new Error(`timed out waiting for ${what}`);
  });
  const release = async (keys) => { for (const k of keys) await page.keyboard.up(k); };
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const yawTo = (s, x, z) => Math.atan2(-(x - s.x), -(z - s.z));
  const eye = (s) => s.y + 1.6 - 0.6 * s.ck;
  const pitchTo = (s, x, y, z) => Math.atan2(y - eye(s), Math.hypot(x - s.x, z - s.z));

  async function turnStep(dYaw, dPitch) {
    const keys = [];
    if (Math.abs(dYaw) > 0.012) keys.push([dYaw > 0 ? 'ArrowLeft' : 'ArrowRight', Math.abs(dYaw) / 1.9]);
    if (Math.abs(dPitch) > 0.02) keys.push([dPitch > 0 ? 'ArrowUp' : 'ArrowDown', Math.abs(dPitch) / 1.4]);
    if (!keys.length) return true;
    for (const [k] of keys) await page.keyboard.down(k);
    await page.waitForTimeout(Math.max(8, Math.min(150, Math.max(...keys.map(([, s]) => s)) * 1000)));
    await release(keys.map(([k]) => k));
    return false;
  }
  async function aim(yawFn, pitchFn, tries = 80) {
    for (let i = 0; i < tries; i++) {
      const q = await state();
      if (await turnStep(wrap(yawFn(q) - q.yaw), pitchFn(q) - q.pitch)) return q;
    }
    return state();
  }
  const aimAt = (x, y, z) => aim((q) => yawTo(q, x, z), (q) => pitchTo(q, x, y, z));

  /** Echo kinds the driver shoots at (sleepers only once they are out; the boss has its own loop). */
  const AIM_Y = { echo: 1.15, brute: 1.45, crawler: 0.62, sleeper: 1.15 };
  const hostile = (e) => e.kind in AIM_Y && !(e.kind === 'sleeper' && (e.state === 'sleep' || e.state === 'break'));
  const stats = { shots: 0, beams: 0 };

  /** Switch weapon slot (Digit1 emitter / Digit2 cannon) if needed. */
  async function equip(slot) {
    const s = await state();
    if (s.w.slot === slot) return;
    await page.keyboard.press(slot === 'cannon' ? 'Digit2' : 'Digit1');
    await page.waitForTimeout(350);
  }

  /** Hold LMB ~1.1 s (charging the Resonance Cannon) while keeping the aim on target(), then release. */
  async function beam(target) {
    await page.mouse.down();
    const t0 = Date.now();
    while (Date.now() - t0 < 1150) {
      const q = await state();
      const [x, y, z] = (await target(q)) ?? [];
      if (x === undefined) break;
      if (await turnStep(wrap(yawTo(q, x, z) - q.yaw), pitchTo(q, x, y, z) - q.pitch)) await page.waitForTimeout(30);
    }
    await page.mouse.up();
    stats.beams++;
    await page.waitForTimeout(750);
  }

  const prio = (x) => x.d + (x.state === 'attack' ? -20 : x.state === 'stunned' ? 6 : x.state === 'emerge' ? 4 : 0);

  /** Fights any Echo that comes for the player (range: chasing within 14 m, idle within 8 m). */
  async function fight(range = 14) {
    for (let n = 0; n < 900; n++) {
      const s = await state();
      if (s.modal || s.gstate !== 'playing') return;
      const e = s.enemies.filter(hostile)
        .map((x) => ({ ...x, d: Math.hypot(x.x - s.x, x.z - s.z) }))
        .filter((x) => x.d < range && (x.state !== 'patrol' && x.state !== 'idle' || x.d < 8))
        .sort((a, b) => prio(a) - prio(b))[0]; // whoever is swinging first, stunned ones last
      if (!e) return;
      if (s.hp <= 0) throw new Error(`player died fighting a ${e.kind}`);
      const useCannon = s.w.cannon && s.w.ammo > 0 && (e.kind === 'brute' || s.w.charges < 1);
      await equip(useCannon ? 'cannon' : 'emitter');
      const y = AIM_Y[e.kind];
      const dYaw = wrap(yawTo(s, e.x, e.z) - s.yaw);
      const dPitch = pitchTo(s, e.x, e.y + y, e.z) - s.pitch;
      if (Math.abs(dYaw) > 0.35) { // mouse flick
        await page.evaluate((y) => (window.__game.player.yaw = y), s.yaw + dYaw);
        await page.waitForTimeout(30);
        continue;
      }
      const aligned = Math.abs(dYaw) < Math.max(0.03, 0.3 / e.d) && Math.abs(dPitch) < 0.09;
      if (process.env.DRIVE_VERBOSE) console.log('[fight]', s.t.toFixed(1), e.kind, e.state, e.d.toFixed(1), 'dy', dYaw.toFixed(2), 'dp', dPitch.toFixed(2), 'hp', Math.round(s.hp), 'w', JSON.stringify(s.w));
      if (aligned && useCannon) {
        await beam((q) => {
          const t = q.enemies.find((x) => Math.hypot(x.x - e.x, x.z - e.z) < 3 && x.kind === e.kind);
          return t && [t.x, t.y + y, t.z];
        });
      } else if (aligned && s.w.charges >= 1 && s.w.cd <= 0 && (e.d < 10 && (e.state !== 'emerge' || e.d < 5))) { // let them come, like a player would
        await page.mouse.down();
        await page.mouse.up();
        stats.shots++;
        await page.waitForTimeout(480);
      } else if (s.w.charges < 1 && !useCannon && e.d < 3.2) {
        await page.keyboard.down('KeyS'); // out of charges: back off while they come back
        await turnStep(dYaw, dPitch);
        await page.waitForTimeout(250);
        await page.keyboard.up('KeyS');
      } else if (await turnStep(dYaw, dPitch)) await page.waitForTimeout(40);
    }
  }

  /** Sneak mode: walkTo holds C as well and does not stop to fight. */
  let crouch = false;
  const setCrouch = (v) => (crouch = v);

  /** Turn towards (x, z), then hold W (and C when sneaking) with small steering corrections; fights Echoes on the way. */
  async function walkTo(x, z, stop = 0.45, maxT = 60) {
    await aim((q) => yawTo(q, x, z), () => 0);
    const keys = ['KeyW', ...(crouch ? ['KeyC'] : [])];
    for (const k of keys) await page.keyboard.down(k);
    const t0 = (await state()).t;
    for (;;) {
      const q = await state();
      if (Math.hypot(x - q.x, z - q.z) < stop) break;
      if (q.t - t0 > maxT) {
        await release([...keys, 'ArrowLeft', 'ArrowRight']);
        onStuck?.(q);
        throw new Error(`stuck walking to ${x.toFixed(1)},${z.toFixed(1)} (at ${q.x.toFixed(1)},${q.z.toFixed(1)})`);
      }
      if (!crouch && q.enemies.some((e) => hostile(e) && Math.hypot(e.x - q.x, e.z - q.z) < (e.state === 'patrol' || e.state === 'idle' ? 7 : 11))) {
        await release(['KeyW', 'ArrowLeft', 'ArrowRight']);
        await fight();
        await aim((qq) => yawTo(qq, x, z), () => 0);
        await page.keyboard.down('KeyW');
        continue;
      }
      const d = wrap(yawTo(q, x, z) - q.yaw);
      await page.keyboard[d > 0.04 ? 'down' : 'up']('ArrowLeft');
      await page.keyboard[d < -0.04 ? 'down' : 'up']('ArrowRight');
      await page.waitForTimeout(25);
    }
    await release([...keys, 'ArrowLeft', 'ArrowRight']);
  }
  const path = async (pts, stop) => { for (const [x, z] of pts) await walkTo(x, z, stop); };

  /** Look at a thing and press E once its prompt is focused. */
  async function use(prompt, [x, y, z], timeout = 8000) {
    await aimAt(x, y, z);
    await until(`window.__game.interaction.focused?.prompt === ${JSON.stringify(prompt)}`, `prompt "${prompt}"`, timeout);
    await page.keyboard.press('KeyE');
  }

  /** Opens a document, checks the author line, closes it. Returns the author line. */
  async function readDoc(prompt, at, errors, screenshot) {
    await use(prompt, at);
    await until(() => !!document.querySelector('#terminal.doc'), 'document overlay', 5000);
    const author = await page.textContent('#terminal .doc-author');
    if (!author || !author.trim().endsWith(':')) errors.push(`document without author line: ${author}`);
    await page.waitForTimeout(600);
    if (screenshot) await page.screenshot({ path: screenshot });
    await page.keyboard.press('KeyE');
    await until(() => !document.querySelector('#terminal'), 'document closed', 5000);
    return author.trim();
  }

  /**
   * Frequency puzzle, played from the screen (MHz readout + SIGNAL MATCH meter).
   * Returns 'lock', or 'closed' if the terminal closed under us (an Echo came too close).
   */
  async function tune(target) {
    const r0 = await tuneInner(target);
    if (r0 === 'closed' && (await page.evaluate(() => !!document.querySelector('#terminal.freq') && !window.__game.modal?.solved))) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    }
    return r0;
  }
  async function tuneInner(target) {
    const read = () => page.evaluate(() => {
      const el = document.querySelector('#terminal.freq');
      if (!el) return null;
      const g = window.__game;
      // a player would step out to deal with Echoes coming in (live terminals only)
      const danger = g.enemies.list.some((e) => !e.dead && e.state !== 'dissolve' && e.state !== 'sleep' && e.kind !== 'boss'
        && e.feet.distanceTo(g.player.position) < 14);
      return {
        mhz: Number(el.querySelector('.mhz').textContent), pct: parseInt(el.querySelector('.pct').textContent, 10),
        status: el.querySelector('.status').textContent, paused: el.classList.contains('paused') || danger,
      };
    });
    const closed = (r) => !r || r.paused;
    let r = await read();
    if (closed(r)) return 'closed';
    if (Math.abs(r.mhz - target) > 1.5) {
      const key = r.mhz < target ? 'KeyD' : 'KeyA';
      await page.keyboard.down(key);
      for (;;) {
        r = await read();
        if (closed(r) || (key === 'KeyD' ? r.mhz >= target - 1.5 : r.mhz <= target + 1.5)) break;
        await page.waitForTimeout(15);
      }
      await page.keyboard.up(key);
      if (closed(r)) return 'closed';
      await page.waitForTimeout(150);
    }
    for (let i = 0; i < 60; i++) {
      r = await read();
      if (closed(r)) return 'closed';
      const diff = Math.round((target - r.mhz) * 10);
      if (diff === 0) break;
      await page.keyboard.press(diff > 0 ? 'KeyD' : 'KeyA');
      await page.waitForTimeout(45);
    }
    let best = (await read())?.pct ?? 0;
    let key = 'KeyW';
    let burst = 160;
    for (let i = 0; i < 40 && best < 93; i++) {
      await page.keyboard.down(key);
      await page.waitForTimeout(burst);
      await page.keyboard.up(key);
      await page.waitForTimeout(60);
      const now = await read();
      if (closed(now)) return 'closed';
      if (now.pct < best) {
        key = key === 'KeyW' ? 'KeyS' : 'KeyW';
        burst = Math.max(25, burst / 2);
      }
      best = now.pct;
    }
    for (let i = 0; i < 40; i++) {
      r = await read();
      if (!r) return 'closed';
      if (r.status === 'SIGNAL LOCK') return 'lock';
      if (r.paused) return 'closed';
      await page.waitForTimeout(100);
    }
    return 'closed';
  }

  return { state, until, release, wrap, yawTo, pitchTo, aim, aimAt, fight, equip, beam, hostile, setCrouch, walkTo, path, use, readDoc, tune, stats };
}
