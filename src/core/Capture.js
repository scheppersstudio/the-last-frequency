// ?capture: debug-only helper that records the pitch-deck clips (scripts/capture.mjs). Off in normal play.
// ?capture skips the title like ?smoke; ?capture=menu keeps the cinematic title. The F3 debug overlay stays off.
// window.__capture: jump(scene, state, [x, z], [lx, ly, lz]), place(), start(), stop() → base64 WebM.
export function installCapture(game) {
  game.debug.toggle = () => {}; // no debug UI in a recording
  let rec = null, chunks = [];
  const api = {
    /** Loads a scene from a checkpoint state, then places the player. */
    async jump(key, state = null, pos = null, look = null) {
      await game.scenes.load(key, { fade: false, state });
      while (game.transitioning || game.scenes.busy || game.state !== 'playing') await new Promise((r) => setTimeout(r, 100));
      game.health.damage = () => {};
      if (pos) api.place(pos, look);
    },
    /** Teleports the player to [x, z] (optional feet y) looking at [lx, ly, lz]. */
    place([x, z, y], look) {
      const p = game.player;
      p.currPos.set(x, y === undefined ? p.currPos.y + 0.5 : y + p.centreToFeet + 0.05, z);
      p.prevPos.copy(p.currPos);
      p.body.setTranslation(p.currPos, true);
      if (look) api.aim(look);
    },
    aim([lx, ly, lz]) {
      const p = game.player, c = p.currPos;
      p.yaw = Math.atan2(-(lx - c.x), -(lz - c.z));
      p.pitch = Math.atan2(ly - (c.y + 0.6), Math.hypot(lx - c.x, lz - c.z));
    },
    start(fps = 60) {
      const stream = game.renderer.renderer.domElement.captureStream(fps);
      chunks = [];
      // H.264 first (hardware encoder): software VP9 at 1080p60 dropped frames on the test laptop
      const types = ['video/webm;codecs=h264', 'video/webm;codecs=vp9', 'video/webm'];
      const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t));
      rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 16_000_000 });
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.start(500);
    },
    stop() {
      return new Promise((res) => {
        rec.onstop = async () => {
          const buf = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer());
          let s = '';
          for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          res(btoa(s));
        };
        rec.stop();
      });
    },
  };
  window.__capture = api;
}
