# The opening chase

The same camera, runner, wardrobe and world remain on the canvas. The room clock runs at 20 ticks per second. Negative ticks select the opening pose, lighting and lens. Tick zero remains the first legal input. The camera holds its stage angle for 450 ms and eases back to the gameplay position by 2.55 s. The background starts scrolling during launch without advancing collisions, score, ghost data or race distance. The officer stays close for the first two seconds of play. Rush retains its continuous pursuit rule.

Local restarts and rematches shorten the lead-in to 900 ms. Online rematches skip the orbit and retain the server countdown. The motion reduction preference removes the camera arc and alternating flash, while retaining the necessary turn and countdown. The whistle, motor rev, chirp, breath and launch use the existing procedural SFX mixer.

The five outfits use the same articulated pelvis, spine, neck, hip, knee, ankle, shoulder, elbow and wrist transforms. Distance and elapsed time drive the stride phase, with opposing arm drive and pelvic yaw. The joint rotations converge over roughly 100 ms. The animation exaggerates stride length to accommodate arcade speeds. It does not use world-space foot locking.

## Verification

Run the commands from the server directory with the game server on port 8080. Use separate runs for performance and socket timing checks.

- `node intro-test.mjs` advances the actual browser animation loop at fixed timestamps. It compares hosted normal motion and offline reduced motion, captures both sequences and validates UI opacity and countdown boundaries. Reports are in [normal](test-output/normal/report.json) and [reduced](test-output/reduced/report.json).
- `node intro-profile.mjs` measures the first three seconds in real time. The capture test above does not measure FPS.
- `npm test` includes the countdown, local mode, movement and first legal input checks. `node room-ux.mjs` and `node socket-io-test.mjs` exercise live multiplayer.
- `node profile.mjs` measures the presets. `node endurance.mjs` samples 120 seconds of gameplay, including pursuit, jumps, lane changes, pickups and hits.

## Observations

All 27 tests passed in the final isolated run. One earlier run alongside Chrome failed a 200 ms WebSocket lane-change assertion. The original test was left intact. The live mixed-client and four-Socket.IO checks passed. Both all-mode browser runs, the 25-check mobile audit, controls, UI, smoke, offline, renderer settings, budget, scenery and hazard checks passed during the pass. The final hosted and offline cinematic captures completed with no console warnings or errors.

The first review caught an offscreen officer, countdown overlap and immediate top shading. The approach now converges on the left of the runner, the side view is wider, the timer appears after the top row fades, and the HUD gradient follows its controls. The final captures test selected frames at 390 × 844. They cannot establish clipping-free motion on every device.

| Chrome on Intel HD Graphics 5500 | Measurement |
|---|---|
| Balanced short profile at DPR 1 | 60.1 FPS, 65.32 mean calls |
| First real-time high-DPR intro | 42.14 FPS, four frames over 50 ms |
| After drawing initial assets under the cover | 49.44 FPS, three frames over 50 ms, maximum 366.3 ms |
| Two-minute Balanced gameplay with adaptive resolution | 44.34 FPS, 63.49 mean calls, 79 peak, 199 frames over 50 ms |
| Sampled renderer memory over two minutes | 36 geometries, 48 textures, 37 programs throughout |

The intro sample improved on average while the longest stall increased. These timings include browser and host contention. Sustained 60 FPS remains an open target. No physical Android or Safari result was obtained.

The game-dev router directed camera and game-feel work. 3dviz-pro-max guided pose, perspective and visual review. Impeccable's local references and an independent motion review guided the UI handoff after its native context engine was unavailable. Addy Osmani's debugging, performance and browser-testing workflows, Superpowers verification and gstack QA guidance informed the checks. Browser automation used Playwright and Chrome DevTools Protocol directly.
