# KITE RAIL gameplay expansion and five-phase QA

## 1. Feel and fairness

The original tests still exercise the legacy eight-section course entry point. The referee and playable local modes explicitly use the expanded generator. A 20 Hz simulation separates collision timing from render rate. Input classification uses the dominant axis at 24 CSS pixels and keeps intents for 180 ms. The validator checks sight distance, one-lane trolley occupancy, timing, token placement, cooldowns and exits. The new tests replay each start lane through all 784 ordered mirrored pairs, including the ten-tick jump/dive combination. They also check 270 seeded Classic courses and a ten-minute controlled Free Run. A legal escape does not guarantee that every player will find it.

Each difficulty was sampled with 100 deterministic matches, three rivals per match and an idle human seat. Contact accuracy is the fraction of encountered rows cleared without a hit. The counts at each checkpoint exclude matches already over.

| Difficulty | Accuracy | Rivals running at 65 s | Rivals running at 80 s |
|---|---:|---:|---:|
| Standard | 87.46% | 52 / 300 | 21 / 300 |
| Hard | 93.87% | 188 / 300 | 155 / 300 |
| Pro | 96.57% | 257 / 300 | 237 / 300 |

## 2. Visual pass

Three.js renders the bridge, poses, trolley and ghost. The lighting pass adjusts ACES exposure, PMREM intensity, cooling fog, star visibility and water reflections. The rail shader uses bridge-local coordinates so the bright reflections follow the lamps. Lime upward markers distinguish jump crates from striped red lane closures. The beam uses yellow downward markers. The trolley has twin amber lights, a lane warning and a panned horn.

[Bridge at dusk](test-output/dusk.png) · [Twilight beam](test-output/twilight.png) · [Night trolley](test-output/trolley.png) · [Night crate and barrier](test-output/night.png)

## 3. Mobile UI review

The independent Impeccable design review and browser detector covered the lobby, mode picker, settings, HUD, spectating and results. The browser detector initially returned 44 findings across five captures including duplicates from behind overlays. Small labels and solo ranking language warranted changes. Intentional sports styling, connectivity glow and contrast scrims were retained. The native Impeccable context engine was unavailable. The actual detector ran through the installed browser bundle. UI/UX Pro Max supplied the touch sizing and spacing checks.

[360 px lobby](test-output/stage360.png) · [Mode selection](test-output/switch360.png) · [Practice](test-output/alert.png) · [Ghost race](test-output/ghost.png) · [Broadcast](test-output/broadcast.png) · [Podium](test-output/podium.png)

## 4. Defects and changes

| Finding | Change and evidence |
|---|---|
| Early re-jump canceled a dive | Down removes older pending jumps. Covered by the fast-fall queue test. |
| A slow render frame could award a collision before an eligible crossover | Dispatch between catch-up ticks. The five-tick reproduction changed from one hit to zero. |
| Two legal moves delivered in one network tick lost the second action | Queue bursts in sequence and acknowledge on execution. The real-socket test now observes lane 2 and a slide. |
| AI chased a kite before a forced lane change | Include the next forced move in route cost. The lookahead fixture now picks the exit early. |
| Time Trial near misses used course time while the player moved on a different clock | Compare with the actual contact tick. |
| Ghost inputs lagged by one tick and adjusted split times could disagree with position | Update the sampled frame on input and use the recorded penalties for replay and split calculation. Added minute rollover and corrupt-record checks. |
| A queued prediction survived a disconnect | Clear unsent predictions on loss, preserve the sequence number and reject snapshots from another round. |
| A replacement seat could receive its predecessor's score | Restrict round snapshots to seats that participated. Checked with a leave, replacement join and reconnect. |
| Host changes could leave stale mode settings | Recheck authority, broadcast current settings on rejection and clear ready flags after authorized changes. |
| A backed-up socket could silently lose a start or final state | Disconnect the slow connection for a complete resync. This path was reviewed in code. |
| Shared invitations could still start a local bot match | Sharing switches to open friend seats. Create and join have distinct entry points. |
| Focus, zoom and picker state were inaccessible | Restore dialog focus, announce selected values and allow pinch zoom outside the live swipe surface. |
| Practice instructions competed with the preceding hit | Shorten the practice alert, label the HUD Practice and show progress instead of a solo rank. |
| First runs looked like improved records and three-way ties repeated explanations | Separate first saves from improvements and group equal placements. |
| Night skyline retained warm daylight fog | Cool the city and water together with the sky. |
| Repeated work in effects, audio and runner updates | Reuse local transforms, right-size instance capacity, avoid repeated silence ramps and adapt Balanced resolution. |

## 5. Verification scope

The browser workflows use the project's isolated Playwright Chrome sessions and the Chrome DevTools Protocol. The gstack QA review followed its evidence and retest workflow using that fallback. The gstack launcher was absent. Superpowers verification and independent code review were applied. The user-facing server and offline bundle use the same client sources. No external invitation or clipboard change was needed for the share tests. They use local substitutes.

Measurements use an Intel HD Graphics 5500 on Windows. Phone-sized viewports do not emulate a phone GPU. No Android device was attached to ADB. Physical Safari, iOS file viewers, Adreno 612, battery and thermal behavior, and zero garbage-collection pauses remain unverified.

### Final checks

| Check | Observed result |
| --- | --- |
| Build and TypeScript | Standalone rebuilt from the hosted client, type check passed |
| Node tests | 26 passed, 0 failed, 0 skipped. Includes 14 pre-existing tests and 12 additions |
| Chrome workflows | Smoke, UX, control, four-seat room, offline, visual, scenery, all five modes hosted and offline, mobile audit, profile and endurance passed their assertions |
| Chrome DevTools | Both all-mode sessions returned empty diagnostic arrays for warnings, errors and failed requests |
| Mobile | 25 lobby, mode picker, settings, practice HUD and result checks at 360, 375, 390, 412 and 430 px with no flagged defects. The spectator controls passed at all five widths too. Simulated 47 px top and 34 px bottom safe areas passed at 430 px |
| Room handoff | Invite switched the CTA to Ready and exposed three open seats. Focus returned to the mode selector after closing its sheet |
| Local records | Both Chrome workflows completed a seeded trial and displayed its recorded ghost on rematch. Corrupt data and unavailable storage fall back to local play |

### Performance

The short 390 × 844 renderer profile measured 58.7 FPS and 62.91 mean calls on the 60 FPS preset, 58.7 FPS and 69.51 calls on Balanced, and 51.0 FPS and 69.03 calls on Ultra. These are short samples, not limits.

The final two-minute Balanced renderer test at emulated DPR 3 sampled 6,732 frames after the first second. Resolution adapted from a 487 px drawing buffer width to 351 × 759. Average frame rate was 56.57 FPS. Mean draw calls were 68.15, peak 82. Frame times were 32.6 ms at p95, 34.6 ms at p99, and 116.6 ms maximum. Nineteen samples exceeded 50 ms. Sampled heap ranged from 8.7 to 15.0 MiB. Resource counts settled at 37 geometries, 39 textures and 30 shader programs after warm-up. The test cycles player motions, hazards and pursuit independently of capture so it reaches the full two minutes. Its FPS is a renderer measurement, not an online match measurement.

The rapid runner-switch tests measured 37.1 FPS and 31.4 FPS on the last two runs. The target of a sustained 60 FPS is still open. The tests did not identify the long frames as GC pauses.

[Safe-area capture](test-output/safe-area.png) · [Trial result](test-output/trialFinish.png) · [Settings](test-output/pause360.png) · [River](test-output/river.png)
