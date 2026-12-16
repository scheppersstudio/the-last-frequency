# 12M Cinematic main menu + pause + loading
- New `src/ui/MainMenu.js` + `menu.css`. Hooks only: `UI.mountScreen()` and the title/pause/new-game flow in Game.js. All `data-a` kept; new: `continue`, `controls`, `close`.
- Title: live forest, 80 s camera path (car → road → tower lights / relay window), fog drift, tower signal ripple, rare lightning + thunder, dark left gradient. Left-aligned glitching logo, tagline, text menu with red focus bar, tick/click sounds, keyboard + mouse, music waveform, footers.
- Panels (settings / controls / credits) on the right in dark glass. Controls fixed to the code: C or Ctrl crouch, arrows look.
- NEW GAME: push into fog → black → loading (real LoadingManager + scene progress, tips) → play. CONTINUE appears after MAIN MENU from pause or SIGNAL LOST.
- Pause in the same style over the blurred game.
- Menu FPS 42–45 at Medium (it was 32 before the overlays were cut back).
- Screenshots: before = 12M-menu-before-*.png; after = 12M-menu-after-{start,menu,focus,settings,controls,credits,loading,loaded,pause,pause-settings}.png. `npm run menu` regenerates them.
- Tests: build, test:smoke, test:opening pass; flow check menu → new / continue OK. test:death also fails on unmodified main (waiting for echo encounter).
