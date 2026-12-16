# A2b footsteps
- Cause: single-step ElevenLabs clips had soft attacks, leaf and room tails, and a noise floor lifted by the A2 boost. The distance stride (0.72 m) did not match the head bob.
- Fix: generated four walking takes (asphalt, concrete, steel grate, dirt). `scripts/audio/footsteps.mjs` cuts 6 heel strikes per surface (7–12 ms to peak, 0.24–0.30 s, faded, levelled).
- Steps follow the head bob again (about 3 steps/s walking, 3.7 sprinting, 1.4 crouching), with alternating feet (pan ±0.16, ±2.5 % pitch).
- Credits: the counter still shows 7,956 used (the API reports 0 for the 4 takes so far).
- Checks: build, smoke and opening pass; `test:audio` steps on all four surfaces. Please listen once: the feel can only be judged by ear.
