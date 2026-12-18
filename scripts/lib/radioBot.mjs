// F1: test bots and the radio switch. Mara's STORY lines wait until the radio is on (V), so a bot
// presses V when INCOMING SIGNAL shows and switches it off again once she is done (Echoes hear it).
export function startRadioBot(page) {
  let stop = false;
  let quietSince = 0;
  (async () => {
    while (!stop) {
      await new Promise((r) => setTimeout(r, 400));
      const s = await page.evaluate(() => {
        const g = window.__game;
        const r = g?.radio;
        if (!r || g.state !== 'playing' || g.modal || g.cutscenes?.active) return null;
        return { ready: r.ready, on: r.on, pending: r.pending.length, busy: g.dialogue.busy };
      }).catch(() => null);
      if (!s?.ready) continue;
      if (!s.on && s.pending) await page.keyboard.press('KeyV').catch(() => {});
      else if (s.on && !s.pending && !s.busy) {
        if (!quietSince) quietSince = Date.now();
        else if (Date.now() - quietSince > 1500) {
          quietSince = 0;
          await page.keyboard.press('KeyV').catch(() => {});
        }
      } else quietSince = 0;
    }
  })();
  return () => (stop = true);
}
