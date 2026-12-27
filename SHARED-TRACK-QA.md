# KITE RAIL shared-track verification

[Live room](test-output/online-rivals.png) · [Spectating C](test-output/broadcast.png) · [Offline bots](test-output/offline-run.png) · [Settings](test-output/blur-setting.png)

## Behavior checked

- TypeScript passed and all 31 Node tests passed with zero failures, cancellations or skips. The new coverage includes 144 seeded Classic and Rush matches across three difficulty levels, seat-specific collisions and tokens, distinct bot decisions and live pose timing.
- Four Socket.IO clients agreed on all four player poses during a jump after a lane change. The check included polling and seat recovery. The mixed WebSocket and Socket.IO room test checked the visible names against the survivors. A saw B/C/D. After A was caught, watching B showed C/D, then watching C showed B/D. Reconnect and rematch passed.
- Chrome passed the five-mode checks over HTTP and offline, plus the smoke, settings, rendering, intro, mobile audit, UI, controls, scenery and hazard checks. The file test verified no external requests and all three ghost settings. The mobile audit reported 25 checks with no defects.
- The three instanced draws were checked for every focus seat and every outfit, including duplicate selections. Checks included opacity, depth writes, shadows, chase state, immediate tag removal, delayed geometry removal and Off. The final draw batching change was rechecked with render-budget, room-ux, offline-test, intro-test and endurance.
- During concurrent testing, two socket tests timed out and a spectator run returned no visible tags. The synthetic clients now allow more input lead time and log the survivors and tags. The isolated reruns passed. Heavy-load reliability needs more testing.

## Balanced rendering

Desktop Chrome with a 390 × 844 touch viewport and device scale factor 3. The two-minute synthetic run keeps all four actors present and cycles the focus runner through lanes, jumps, slides, and patrol. The renderer adjusted the drawing buffer from 526 to 351 pixels wide. The HUD remained at CSS resolution.

| Final renderer | Average FPS | 95th percentile frame | Mean draws | Peak draws |
| --- | ---: | ---: | ---: | ---: |
| [Two minutes](test-output/qa-endurance.log) | 54.7 | 33.2 ms | 65.6 | 82 |
| [Isolated repeat](test-output/qa-endurance-repeat.log) | 58.9 | 17.2 ms | 65.7 | 82 |

The [Pro Rush budget check](test-output/qa-render-budget.log) averaged 71.7 draws and peaked at 76. All three rivals together use three draws and zero shadow draws. The scene retained 36 geometries, 48 textures and 38 shader programs at the first and last samples. Physical Android and Safari performance remains unverified. Neither desktop run held 60 FPS throughout.
