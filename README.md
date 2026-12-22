# AURORA — Interactive Christmas

> "Bring Christmas to Life with Your Hands."

A cinematic, real-time 3D particle Christmas tree built with React Three Fiber and custom GLSL shaders,
controllable with the mouse, the keyboard or webcam hand gestures (MediaPipe, processed locally in the browser).

## Status

- Phase 1 (foundation & visual experience) — complete.
- Phase 2 (interactive particle engine: explode / disperse / assemble) — complete.
- Phase 3 (webcam hand gestures) — implemented; camera pipeline verified automatically with a synthetic
  camera, gesture recognition verified with unit tests. **Real-hand testing is manual** (checklist below).
- Phase 4 (Christmas celebration: scattered opening, fireworks, MERRY CHRISTMAS) — implemented; verified in Chrome with
  keyboard and buttons, and with synthetic hand poses in unit tests.
- Phase 5 (orchestral soundtrack, sound effects, sound controls) — implemented; timing, levels and controls verified
  automatically. **How it sounds must be judged by ear.**

## Quick start (PowerShell)

```powershell
npm install
npm run setup:vision # once: copies the MediaPipe WASM runtime + downloads the hand model (7.8 MB)
npm run dev          # http://localhost:5173
```

Useful URL flags in development:

| Flag | Effect |
|---|---|
| `?stats` | Shows the FPS / quality / GPU readout |
| `?quality=low\|medium\|high\|ultra` | Forces a particle quality preset |

## Scripts

```powershell
npm run typecheck
npm run lint
npm run test
npm run build
npm run capture      # screenshots + FPS in installed Chrome & Edge (dev server must be running)
npm run verify:camera -- http://localhost:5173 [--channel=msedge] [--quality=low]
                     # Phase 2/3 end-to-end checks with a synthetic camera (server must be running)
npm run verify:celebration -- http://localhost:5173 [--channel=msedge] [--quality=low]
                     # Phase 4 end-to-end checks + screenshots (server must be running)
```

If every test suite fails with `Cannot read properties of undefined (reading 'config')`, the terminal was opened with a
lowercase drive letter (`c:\...`). Run `cd C:\...\aurora-interactive-christmas` (capital C) and try again.

`predev` / `prebuild` re-copy the WASM runtime automatically (offline) and warn if the model is missing.

## Controls

### Mouse & keyboard

| Input | Action |
|---|---|
| Left drag | Orbit around the tree |
| Scroll | Zoom |
| Double-click | Smoothly reset the camera |
| H | Hide / show UI |
| F | Toggle fullscreen (ESC exits) |
| **Space** | Cycle particles: tree → explode → disperse → tree (the first press assembles the tree) |
| **R** | Assemble the tree and celebrate |
| **C** | Toggle hand (webcam) control on / off |
| **M** | Mute / unmute all sound |
| Top-right music button | Music play / pause, music and effects volume, mute, effects on / off |
| Bottom-right buttons | Assemble · Explode · Disperse |
| Bottom-left switch | Mouse / Hand control mode |

### Hand gestures (Hand mode)

Hold one hand 40–80 cm from the webcam, palm facing the camera.

| Gesture | Effect |
|---|---|
| ✋ Open palm | Explode the tree. The wider the hand opens, the stronger; raising the hand adds more. |
| ✊ Closed fist | Assemble the tree; fireworks and MERRY CHRISTMAS follow once it is complete. |
| 🤏 Pinch (thumb + index touch) | Disperse into a floating orbit. While pinching, open thumb and index apart (other fingers tucked) to dial the spread. |
| ↔ Move hand left / right | Turn the tree (joystick style: centre = hold, further out = faster). |
| Hand leaves the frame | The current state is held; rotation eases to a stop. |

Mouse orbit, zoom and keyboard keep working in Hand mode. "Stop camera" (or C) releases the webcam.

## Christmas celebration (Phase 4)

1. The experience opens with the particles scattered and floating.
2. Assembling the tree (fist, R, Space or the button) takes about 2.2 s.
3. When assembly completes, fireworks start; MERRY CHRISTMAS fades in 0.8 s later and stays. The fireworks are
   full for about 24 s, thin out with the music and stop by 64 s. The tree keeps turning.
4. Exploding or dispersing the tree fades the message out. Assembling again starts a new celebration.

It plays once per assembly: holding the fist, pressing R repeatedly or a brief flicker out of the tree does not restart it.

- `src/celebration/celebrationConfig.ts` — every timing and trigger rule.
- `src/celebration/CelebrationController.ts` — observes ParticleEngine and runs the show (no rendering code).
- `src/fireworks/` — shell design and a fixed-size GPU particle pool; trajectories are computed in `fireworks.vert.glsl`.
- `src/components/UI/ChristmasMessage.tsx` — the text (styles in `globals.css`). It stays visible when the UI is hidden with H.

## Sound (Phase 5)

| Moment | Sound |
|---|---|
| Scattered particles | Silence |
| Assembly begins | `build.mp3`: soft strings swelling for 2.2 s, plus a sparkle |
| Assembly complete (0 s) | `main.mp3` starts on its climax, together with the fireworks |
| 0.8 s | MERRY CHRISTMAS appears with one bell chime |
| 19–34 s | Grand statement, then the music calms |
| 48–75 s | Harp, flute and glockenspiel; ends softly in G major. No loop |
| Tree scattered | Music fades out. The next complete assembly plays from the beginning |

- The ENTER click unlocks sound. If the browser still blocks it, an "Enable sound" prompt appears; visuals never wait for audio.
- Music can be switched off before the celebration. Switched on during it, it joins at the current point. After the
  track has ended, play replays it. Volumes, mute and effects on/off are remembered; music on/off is not.
- `src/audio/audioConfig.ts` — files, levels, fades and repeat limits. `AudioManager.ts` — playback.
  `CelebrationAudioController.ts` — celebration events → sound.
- **Your own soundtrack:** replace `public/audio/music/main.mp3` (it must begin on its climax) and `build.mp3`.
- **Sources and licences:** [public/audio/LICENSES.md](public/audio/LICENSES.md).
- **Re-rendering the score** (Python with numpy + scipy, and ffmpeg): `python scripts/audio/fetch_samples.py <folder>`
  (about 1 GB, keep it outside the project), then `python scripts/audio/render_score.py <folder>`.

## Architecture (Phase 2/3)

```
keyboard / HUD buttons ─┐
                        ├─► ParticleEngine (src/particles/ParticleEngine.ts)
GestureController ──────┘     state TREE | EXPLODED | DISPERSED, critically damped springs
      ▲                        │ weights: explode, disperse, intensity (no per-particle CPU work)
      │                        ▼
GestureRecognizer         InteractionDriver (update once per frame) ─► ParticleSystem / Ribbon /
  (hysteresis+debounce)                                                 Ornaments / Star read weights
      ▲                                                                 → tree.vert.glsl blends tree ↔
handFeatures (invariant)                                                  aExplode / aDrift on the GPU
      ▲
OneEuroFilter (landmark smoothing)        HandRotationController ─► ChristmasTree rotation velocity
      ▲
HandTrackingService (webcam + MediaPipe Hand Landmarker, local) ◄── useHandTracking (lifecycle)
```

- `src/particles/scatterTargets.ts` precomputes per-particle explosion offsets and dispersion homes once.
- `src/gestures/gestureConfig.ts` holds every gesture threshold (hysteresis enter/exit, debounce, cooldown).
- The store only receives discrete changes (state, camera status, gesture) — never per-frame data.

## Hand tracking: assets, licenses and privacy

| Item | Source | License |
|---|---|---|
| `@mediapipe/tasks-vision` 1.4.0 (npm) | Google | Apache-2.0 |
| `public/mediapipe/wasm/vision_wasm_internal.{js,wasm}` | copied from the npm package | Apache-2.0 |
| `public/models/hand_landmarker.task` (float16 v1) | `storage.googleapis.com/mediapipe-models/…` (downloaded once by `npm run setup:vision`) | Apache-2.0 |

- No API keys, accounts, paid services or cloud inference. Everything is served from the app's own origin.
- Webcam frames go only into the in-browser model; nothing is uploaded, recorded or stored.
- The camera is released (all tracks stopped) on Stop camera, on switching to Mouse mode, when leaving the page,
  and if the camera disconnects.
- `@mediapipe/tasks-vision` contains a built-in usage-metrics logger that posts task/latency statistics (not images)
  to `odml.pa.googleapis.com`. `index.html` sets a `connect-src 'self'` Content-Security-Policy that blocks it; the
  browser console shows the blocked request. Keep this CSP (or an equivalent header) when deploying.

## Manual test checklist (real webcam)

Automated checks cannot show a real hand to the camera, so please verify:

1. Click **Hand** (or press C) → browser asks for camera permission → allow → status "Show your hand", preview appears.
2. Show an open palm → label "Open palm · explode", tree bursts; open/close fingers partly → strength follows.
3. Raise / lower the open hand → explosion grows / shrinks.
4. Make a fist → "Fist · assemble", tree reforms, then fireworks and MERRY CHRISTMAS. Keep holding: the show must not
   restart. Fist must never read as pinch.
5. Touch thumb and index (pinch) → "Pinch · disperse"; keep other fingers tucked and open thumb/index apart → spread grows.
6. Move hand left / right → tree turns; centre → stops.
7. Quickly flick between gestures → no flicker; changes need ~0.15 s of a steady pose.
8. Remove the hand → state holds, "Waiting for hand".
9. Stop camera → webcam light turns off. Block permission in site settings → "Permission denied" + Retry; mouse still works.
10. Repeat at `?quality=low` on a weaker laptop and with different lighting.
