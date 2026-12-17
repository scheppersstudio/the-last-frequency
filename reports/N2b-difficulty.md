# N2b teaching + difficulty (Dilshan PC)
1. Tips: crouch, hide, lure, stun, jam, glow. Each shows once (key card + Mara line, Enter skips). Pause has a **? HELP** page; the Controls panel is updated. `test:tips` PASS.
2. New line `n_tip_crouch` (VO requested from Sun in NIGHT-PLAN). All other N2 line ids exist.
3. Full re-test on merged main: smoke, opening, death, facility, tunnel, reactor ×2, stealth, tips, cutscenes, audio, fullrun (mid 15:02), fps (≥ 58 on Medium): all PASS.
4. Difficulty (headed, `&qte=manual`, `scripts/difficulty.mjs`), before → after:
   - Walking upright past patrols: heard at ~4.3 m (unchanged, fair). Careful crouch: 0/3 heard.
   - Grab at a casual 4 presses/s: failed → breaks free in 2.5 s (5/s 1.8 s, 6/s 1.5 s). Grabs 35 % → 25 %, 25 s apart.
   - Locker while holding breath correctly: found (5 s ran out) → safe with 4.5 s left (8 s breath, prompt at 2.6 m, the Echo listens 2.6 s then walks off).
5. Fixed: `Echo.dispose()` left its physics capsule behind, an invisible blocker after a mid-scene `enemies.clear()`.
After tuning: smoke, stealth, tips, death, facility, tunnel and reactor all PASS.
