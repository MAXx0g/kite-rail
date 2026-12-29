# KITE RAIL release verification

The local production server returned the same HTML and JavaScript as the generated files. The offline game contains the identical 1,610,452-byte JavaScript payload. Production serves only index.html and app.min.js as static assets. The private file checks returned HTTP 404. The release contains no source maps. Browser code remains inspectable even after obfuscation.

## Build and tests

The production build and TypeScript check passed. The automated suite passed 86 tests, with no skips or failures. All 29 browser and multiplayer checks passed across the initial run and targeted reruns. The table below uses the last result for each check. Some rendering and latency probes require loopback development modules. Separate Chrome DevTools checks exercised production and the standalone file.

## Chrome observations

Chrome saw / and /app.min.js as hosted HTTP resources. The offline page requested no network resources. Each page used one running AudioContext and a local music worker, with no errors or warnings in the release check. The four-player check covered reconnect, spectator switching, results, rematch and leaving. Both spectator checks at 360 × 640 placed the bar between y = 575 and 633 after the notice cleared.

| Balanced sample on Intel HD 5500 | FPS | 95th percentile frame time | Frames over 50 ms |
| --- | ---: | ---: | ---: |
| Hosted Time Trial, 20 s | 56.3 | 17.3 ms | 6 |
| Offline Time Trial, 20 s | 59.1 | 16.8 ms | 0 |
| Instrumented renderer, 2 min | 58.8 | 17.2 ms | 11 |

The debugger was detached during the two Time Trial samples. The renderer averaged 42.3 draw calls with a peak of 45. It retained 28 geometries, 48 textures and 33 shader programs at the first and last memory samples. These measurements do not establish sustained 60 FPS, a before-and-after comparison, physical phone performance, or memory behavior under production load on Render.

## Reproducing the checks

From server/, run npm run build, npm run check and npm test. Follow the two-server setup in README.md for npm run qa:browser. Run npm run qa:release -- --profile separately for network, audio and frame timing. Browser logs and screenshots are written under test-output/.

| Check | Latest result |
| --- | --- |
| socket-io-test | PASS |
| solid-wire | PASS |
| smoke | PASS |
| room-ux | PASS |
| squad-test | PASS |
| control-test | PASS |
| v2-check | PASS |
| festival-test | PASS |
| modes-test | PASS |
| offline-test | PASS |
| v2-check --offline | PASS |
| festival-test --offline | PASS |
| modes-test --offline | PASS |
| squad-test --offline | PASS |
| ux-test | PASS |
| render-test | PASS |
| mobile-audit | PASS |
| intro-test | PASS |
| intro-profile | PASS |
| latency-test | PASS |
| stack-test | PASS |
| solid-preview | PASS |
| render-budget | PASS |
| draw-audit --ultra | PASS |
| aura-test | PASS |
| scenery-test | PASS |
| visual-check | PASS |
| profile | PASS |
| endurance | PASS |
