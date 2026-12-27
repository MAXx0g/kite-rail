# KITE RAIL v2.0 · verification notes

The multiplayer host serves the modules in `client/` and the standalone file bundles the same modules, styles, fonts, assets, sound synthesis and renderer. The standalone game uses local AI. Invite links and room codes require the hosted game.

## How to try the update

1. Start the host with `npm start` in `server` and open [the local lobby](http://localhost:8080). On another device use the host's reachable address.
2. Set a display name. Claim today's reward, then open Store and try a hat, outfit and trail. A preview only changes your look once you equip it.
3. Choose Knockout or Rush and set the room size. Leave the bot toggle off for a human field or turn it on to fill empty seats. Invite the other runners and ready up.
4. Watch the clock count up. Use a ramp to collect roof coins, jump across a gap, and dodge a trolley sideways. After capture, tap a live runner badge to see their private track and powers. Choosing Leave to lobby after capture still saves your earnings.

## Checks

- TypeScript and 49 automated tests passed. Coverage includes 2P, 3P and 4P, host migration, five-second seat recovery, independent race streams, appearance sync, 10 minutes of continuous route generation, simultaneous forfeits, every mirrored section join, roof physics, powers, input buffering, personal bests, daily streaks and duplicate payouts.
- The AI test ran 100 seeds per difficulty with three opponents per seed. Each level uses the same measurement of hazard avoidance.

| Difficulty | Avoided | Alive at 65 s | Alive at 80 s |
| --- | ---: | ---: | ---: |
| Standard | 88.15% | 52 / 300 | 28 / 300 |
| Hard | 94.17% | 190 / 300 | 151 / 300 |
| Pro | 96.70% | 257 / 300 | 232 / 300 |

- Chrome and Playwright covered all five modes on the host and the offline file, including a completed 1,000 m time trial and replay. DevTools checks collected no console errors or warnings in those runs. The mobile audit returned zero defects across 25 checks.
- A deterministic offline race confirmed a magnet pickup, live spectator switching and exit, followed by a second-place finish worth 9 collected coins, 6 survival coins and 35 placement coins. The additional 50 coins persisted across reload.
- Live integration checks exercised synchronized room traffic over Socket.IO and WebSocket, polling, shared codes, input delivery, reconnects, ready resets and rematches.
- Regression fixes included preserving the host on reseating, aging out unacknowledged inputs, keeping the original race seat through the result animation, avoiding double-counted roof height, paying out on spectator exit and preventing a daily notification from covering the store purchase button.

## Screenshots

[Lobby](test-output/v2-lobby.png) · [Room size](test-output/v2-room.png) · [Calendar](test-output/v2-daily.png) · [Store](test-output/v2-store.png) · [Trail](test-output/v2-trail.png) · [Race](test-output/v2-race.png) · [Power](test-output/v2-file-power.png) · [Capture](test-output/v2-file-capture.png) · [Spectating](test-output/v2-file-spectate.png) · [Podium](test-output/v2-file-podium.png) · [Replay](test-output/ghost.png)

## Renderer measurements

Balanced in headless Windows Chrome, emulating portrait phone viewports. Counts include the shadow and postprocessing passes.

| Scenario | Average calls | Peak calls |
| --- | ---: | ---: |
| Pro Rush, 390 × 844 | 45.75 | 46 |
| Pro Rush with four outfits, hats, trails and powers, 360 × 640 | 46.84 | 47 |
| Two minutes of equipped Knockout, 390 × 844 | 44.01 | 48 |

The endurance harness cycles lanes, jumps, slides, patrol and all powers in the real renderer with three translucent rivals. It bypasses eliminations to keep a full field for two minutes. After the first second it measured 7,093 frames at 59.61 FPS. The 95th percentile frame was 16.8 ms and the 99th percentile was 17.7 ms. Two frames exceeded 50 ms. The longest was 83.3 ms. Balanced adaptive rendering reduced the internal width from 526 to 351 pixels. The 12 memory samples all had 28 geometries, 48 textures and 34 programs. JavaScript heap samples ranged from 9.5 to 15.4 MiB. These data do not establish zero allocations, zero garbage collection or locked 60 FPS on a phone.

Hardware coverage is limited to the Windows host. Physical Android GPU, iOS Safari, thermal throttling and remote tunnel behavior remain unverified. The benchmark predates the final contrast adjustment to gap edge strips and lamps. The final hazard and draw checks use the updated geometry.

[Roof ramp](test-output/v2-roof.png) · [Gap](test-output/v2-gap.png) · [Striped barricade](test-output/v2-stripe.png) · [Split gate](test-output/v2-split.png) · [Trolley](test-output/trolley.png)

## Five phases

1. Superpowers writing-plans and the game-development router with Game Loop 3.0 guided the protocol, states and deterministic simulation. See [implementation plan](V2-PLAN.md).
2. 3dviz-pro-max and the game-development guidance informed the rig, hazard batches, lights and camera.
3. UI UX Pro Max, frontend-ui-engineering, web-design-guidelines and Impeccable informed the lobby, wardrobe, overlays, mobile checks and polish. Impeccable guidance was applied manually to browser screenshots because its native context launcher was unavailable.
4. performance-optimization and code-simplification guided the shared meshes, shader batches, pool sizing, bounded route windows and measurements.
5. Superpowers test-driven-development and verification-before-completion, doubt-driven-development, browser-testing-with-devtools, debugging-and-error-recovery and code-review-and-quality guided regressions, independent review and browser checks.

Run the checks from `server/` with the host active. Use `npm run check`, `npm test` and `npm run build`. Browser checks use `node <script>.mjs`. Run performance jobs separately.

- Rooms and controls — `socket-io-test`, `room-ux`, `smoke`, `mobile-audit`, `ux-test`, `control-test`
- Screens and packaging — `v2-check`, `modes-test` (repeat both with `--offline`), `intro-test`, `offline-test`, `render-test`, `visual-check`, `scenery-test`
- Rendering — `render-budget`, `draw-audit`, `endurance`
