# KITE RAIL rendering verification

The network server serves the client modules directly. The 3,778,710-byte standalone file bundles the same entry point, Three.js, fonts, artwork and shaders. No new network resources are required. The renderer takes the simulation snapshot and interpolated tick as inputs. No changes were made to the rules, course generator, hitboxes, AI, networking or record formats.

## Visual review

These are Chrome captures. The river view uses the scenery inspection camera. Hazard views use controlled rows at known distances. The lobby, settings, and ghost were captured through the actual interface.

- [Lobby](test-output/renderer-lobby.png) and [speed blur preference](test-output/blur-setting.png)
- [Wooden crates](test-output/crate.png), [signal gantry and sparks](test-output/slide.png), [trolley at night](test-output/trolley.png), [officer and skate ribbons](test-output/chase.png)
- [Dusk river and kites](test-output/river.png), [twilight](test-output/twilight.png), [festival night](test-output/night.png), [Time Trial replay](test-output/ghost.png)

The first HDR captures showed harsh edge aliasing, overbright patrol reflections and white signal lenses. The final pass filters high-contrast edges, lowers the patrol intensity and bloom contribution, and multiplies lens emission by its per-instance color. The lobby had inherited three vote lane overlays through an undefined visibility flag. The corrected capture shows the bare track. On the 60 FPS setting, bloom and speed blur are disabled. The nearest pair of lamps supplies inverse-square local lighting. Distant lights use emissive lenses, additive cones and deck halos. The sky uses a stepped volumetric layer with advected, layered texture noise and forward scattering. It is a procedural atmosphere and does not simulate weather.

## Performance measurements

Hardware was Intel HD Graphics 5500 through Chrome ANGLE D3D11. The 390 × 844 viewport emulates mobile dimensions. There was no device listed by ADB. These results cannot certify sustained Android performance, Safari support, or zero garbage collection.

| Experiment | Observation |
|---|---|
| Original DPR 1 short profile | 60.1 FPS, 69.5 reported Balanced calls. Original counters excluded shadow submissions. |
| Add HDR and include all passes | 79.88 mean Balanced calls. |
| Cull out-of-view riverbank batches in the portrait chase view | 69.88 mean calls in the next sample. Kept. |
| Added hazard details and mapped articulated rigs | Short Balanced sample under load reached 46.3 FPS with 68.28 calls. This led to shared shader variants, preallocated tint buffers, compilation for the actual scene target and simpler small trim in chase view. |
| Pro Rush draw budget | After batching, 68.17 mean calls, peak 73. The prior sample measured 72.75 and 79. The state snapshot matched after rendering. Measured widths at DPR 3 were 526, 429, 780 and 526 pixels through Balanced, 60 FPS, Ultra and Balanced. |

The first two-minute build averaged 58.63 FPS with 67.40 calls and a peak of 84. To reduce that peak, the final build batches paired lamp halos with their deck pools, integrates small lamp cores into their glow billboards, combines compatible hardware, and skips the hidden central piers in portrait play.

| Final short profile | FPS | Mean calls including shadows and post | Longest sampled frame |
|---|---:|---:|---:|
| 60 FPS | 60.1 | 51.69 | 16.9 ms |
| Balanced | 60.1 | 63.52 | 16.8 ms |
| Ultra | 60.1 | 63.52 | 16.8 ms |

The short profile uses the same scripted camera and DPR 1 as the original. It is sensitive to machine load. The two-minute test starts at DPR 3 with the Balanced cap and allows adaptive resolution. It drives the renderer through running, jumps, slides, pickups, impacts, pursuit and Sudden Death. FPS is measured by browser animation frames. Timings include the browser and driver.

### Final two-minute Balanced run

The final sample measured **59.52 FPS**, **62.61 mean calls** and **79 peak calls** across 7,083 measured frames after warmup. The p95 was 16.8 ms and p99 was 17.4 ms. Two frames exceeded 50 ms, with a maximum of 83.3 ms. The renderer adapted from 526 pixels wide to 429 × 928, corresponding to a DPR reduction from 1.35 to 1.1. The sampled JS heap ranged from 8.4 to 14.6 MiB. After 50 seconds, the samples held steady at 30 geometries, 47 textures and 37 shader programs. The draw budget held for this run. These measurements do not establish a stall-free or allocation-free renderer.

## Regression results

- TypeScript, bundle generation and all 26 Node tests passed, including 784 mirrored section joins, AI accuracy, scoring, replays and real WebSocket reconnects.
- Headless Chrome checks covered the offline boot, smoke, UI, control, mobile layout, multiplayer, scenery and hazard scripts. The mobile audit reported 25 checks with no defects.
- A hosted transition from Free Run to Rush first timed out and then exposed a stale score before the animation loop had refreshed the HUD. Match start now initializes the HUD synchronously from the new state. Both unmodified all-mode scripts passed on the rebuilt client and file with empty diagnostic arrays, including the complete trial and PB ghost replay.
- Added `server/render-test.mjs` for offline speed blur persistence and both automatic overrides, and `server/render-budget.mjs` for scene state, resolution and draw counts. Both passed.
- The 3dviz-pro-max skill informed shape, material scale, light placement and inspection. The performance-optimization skill informed profiling, batching and measurement. All new graphics are authored in local Three.js, canvas and GLSL code.
