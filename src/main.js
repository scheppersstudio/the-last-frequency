import '@fontsource/rajdhani/400.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import './ui/style.css';
import { Game } from './core/Game.js';

const game = new Game(document.getElementById('app'));
game.init().catch((err) => {
  console.error('[boot] failed to start', err);
  const boot = document.getElementById('boot');
  if (boot) boot.textContent = 'Failed to start. WebGL2 is required (Chrome / Edge recommended).';
});

if (import.meta.env.DEV || game.smoke || game.capture) window.__game = game;
