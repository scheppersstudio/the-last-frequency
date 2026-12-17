/**
 * The 5-second hook. The shots themselves are data (COLDOPEN in src/data/cutscenes.js, played by
 * src/systems/Cutscene.js): static → Mara's weak voice → "MARA VALE — MISSING 3 YEARS", "2049" →
 * Elias in the driver's seat. This only starts it and hands control back to the forest.
 */
export class ColdOpen {
  constructor(game, { onDone }) {
    this.game = game;
    this.done = false;
    this.started = false;
    this.onDone = onDone;
  }

  start() {
    const g = this.game;
    g.closeModal?.();
    g.mark?.('cold_open');
    g.cutscenes.play('COLDOPEN').then((ok) => {
      this.done = true;
      if (!ok) return; // aborted: back to the menu
      g.mark?.('cold_open_done');
      this.onDone?.();
    });
  }
}
