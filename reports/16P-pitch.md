# 16P Web pitch deck + gameplay clips (2026-12-17)

**Deck:** `pitch/index.html` has 9 slides in plain HTML/CSS/JS and works offline from file:// (Rajdhani bundled, QR codes as local SVG). Keys: ←/→/Space/click, F fullscreen, N notes, slide number. Every slide has 3–4 sentences of speaker notes.
**Clips:** `pitch/clips/01–09` are MP4 H.264, 1280x720, faststart, 0.5–3.0 MB each, with a poster JPG from the middle frame. They were recorded in headed Chromium at 1920x1080 on Medium through the debug-only `?capture` mode (`src/core/Capture.js`): checkpoint jump, F3 locked off, canvas MediaRecorder.
**Recording method:** clips 1, 2, 3 and 8 use the CDP screencast because the title text, subtitles, frequency puzzle and choice screen are HTML, not canvas. Clips 4–7 use canvas.captureStream(60) + MediaRecorder. Clip 9 is a montage cut from clips 2, 5, 6 and 7.
**Scripted shots:** the view eases toward a look target each frame (no jitter), walking uses real W input, and hits are helped along by Enemy.hit so every fight finishes on camera.
**Numbers on slides 7–8 come from the repo:** 24 ai-logs (14 Bedrock kit + 10 personal after 21:59 on 16 Dec), 61 voice lines, 117 SFX, 46 GLB models, 21k lines in src (90 files), 24 scripts, FPS from 15Q-qa, 62.5 MB build, and 12–15 min play (14S estimate 11:31–18:06).

## Problems → fixes
- Software VP9 at 1080p60 dropped frames, so canvas clips came out shorter than real time (9 s → 3.8 s). The recorder now uses H.264 first. Clip 2 still came out short, so it uses the screencast.
- The radio walk ran into a tree. The walk now starts from the real spawn.
- The first Echo never spawned: its trigger is z < −42. The walk now starts at −39 and keeps walking until the Echo is within 8 m.
- The generator-room shot was black (wrong side of the wall). It was replaced with the main corridor plus the security door opening.
- The tunnel clip was 17.6 s, so it is now trimmed per segment to 10 s.
- The title video showed the game's own menu text, so the clip is cropped.

## Checks
`node scripts/pitch-shots.mjs`: 9/9 slides with videos playing, no text over a video, smallest text 28 px, notes overlay and fullscreen work. Screenshots are in `reports/16P-slide-1..9.png` and `16P-slide-notes.png`. `npm run test:smoke` PASSED.
**Open:** the Echo in clip 4 is small and far away. Clips 3 and 7 run 10.6 and 10.7 s. The generator room is not shown.
