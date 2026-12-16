# 14S-C: audio mix

**Voice above the bed:** during a line the music sits at ×0.38 (−8.4 dB, was −6) and the ambience at ×0.50 (−6 dB, it was not ducked before). Measured medians come from 209 samples in test:audio. The scanner and voice ducks multiply.
**No clipping:** a master limiter (DynamicsCompressor −3 dB, 20:1) sits at the end of the chain. The two files above 0 dBTP were fixed: crawler_screech (−6.9 → −14 LUFS) and hatch_open (true peak capped).
**Consistent loudness:** 29 voice files moved to −21 LUFS, so all 61 lines now sit within −22…−20 LUFS (was −23.9…−17.9). `scripts/audio/level.mjs` is idempotent; `scripts/audio/loudness.mjs` writes the survey to `14S-loudness.json`.
**No silent gaps:** the new sampler finds 0.0 s with neither music nor ambience in forest, facility, tunnel and reactor. The tunnel now gets its own `tunnel_ambience` bed (it was unused) and an AmbientLife set (drips, creaks, rockfall).
**Coverage:** 91 distinct sounds played, 0 failed, 0 silent game events. The stale "planned" flags are cleared because brute, crawler, boss, cannon, tube and tunnel events are all wired. They are still not reached by this short run; test:fullrun (14S-D) covers the whole game.
**Only touched:** src/audio (AudioManager, AmbientLife, sounds.js), audio files, scripts/audio and the audio test.
**Tests:** build, test:smoke, test:opening and test:audio pass.
