# KITE RAIL · Festival HUD and soundtrack

## Browser checks

The multiplayer client and the standalone HTML share the same HUD, stylesheet and audio engine. The Chrome checks used Playwright and the DevTools Protocol on Windows. The offline run loaded the standalone file with networking disabled.

- All 51 Node tests passed. TypeScript passed.
- The four-player room check covered reconnect, spectator switching, results, rematch and exit. It checked controls at portrait widths of 360, 375, 390, 412 and 430 pixels. Active racing leaves the bottom 55% clear of buttons. Spectator controls use the bottom edge.
- The 360 × 640 spectator dock spanned y = 575–633. The capture message took the top status row for 2.5 seconds. The message and the central broadcast area both measured zero height after it cleared. Switching runners did not restart the message.
- DevTools observed one audio context per page, created after interaction. The signal checks measured real samples on the music bus. They verified lobby playback, muting and restoring, independent volume settings through reload, the extra patrol layer, pause and capture ducking, and reward cues.
- Score generation runs in a temporary worker. It synthesizes the samples once and passes them to Web Audio. The run and chase layers share one clock. No external music assets are required.

## Balanced rendering

The same Windows Chrome instance configuration ran the renderer harness twice, once using the previous sources from commit `dd71cbf` and once with the new HUD and soundtrack. Each test ran for 120 seconds, excluding the first second from frame timings. The simulated viewport was 390 × 844 at DPR 3. Both runs adapted the internal width from 526 to 351 pixels.

| Metric | Previous build | Festival with music |
| --- | ---: | ---: |
| Average FPS | 59.19 | 59.47 |
| 95th percentile frame | 16.8 ms | 16.8 ms |
| 99th percentile frame | 33.2 ms | 18.0 ms |
| Frames over 50 ms | 4 | 1 |
| Mean draw calls | 44.02 | 43.99 |
| Peak draw calls | 48 | 48 |

An earlier music-enabled run averaged 56.83 FPS. The final version removes background blur under opaque race controls. Measurements show no material regression on this host. Small differences can reflect run-to-run variance. This scripted test cycles four equipped runners, lane changes, powers and patrol. It does not reproduce an entire network session or establish performance on physical Android or iOS hardware.

## Local evidence

[Lobby](test-output/v2-file-lobby.png) · [Outfits](test-output/v2-file-outfit.png) · [Headgear](test-output/v2-file-store.png) · [Trails](test-output/v2-file-trail.png) · [Daily reward](test-output/v2-file-daily.png) · [Race](test-output/online-rivals.png) · [Capture notice](test-output/festival-file-notice.png) · [Spectator view](test-output/festival-file-clear.png) · [Pause](test-output/festival-file-pause.png) · [Podium](test-output/podium.png)

The optional [lobby](test-output/festival-lobby.wav), [run](test-output/festival-run.wav) and [reward](test-output/festival-claim.wav) previews render the original synthesis without gameplay effects. The run preview brings in the chase layer halfway through.

Run `node festival-test.mjs`, `node festival-test.mjs --offline`, `node room-ux.mjs` and `node mobile-audit.mjs` from `server/` with the host active. Run `node endurance.mjs` separately for timing measurements.
