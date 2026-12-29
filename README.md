# KITE RAIL v2.0

Two to four runners race on one bridge. The last runner standing wins.

Open **KITE-RAIL.html** to play all five modes offline. All art, Three.js, fonts, and procedural sound are local. Some phone file viewers disable JavaScript. Open the hosted game in Safari or Chrome on those devices. To play with friends, use the server below.

## Pick a run

Use the two selectors above the start button to change mode and difficulty. Records stay on this device, separated by mode and difficulty. Private browsing, blocked storage, and some file viewers can prevent saving. A hosted URL and a downloaded file can have separate records.

| Mode | Goal | Record |
| --- | --- | --- |
| Knockout | Outlast the other runners. Survive an eight-second warning after the first hit. Sudden Death begins at 80 seconds. The race has no time limit. | Placement, then survival time and kites |
| Free Run | Keep going through dusk, twilight and festival night. Two hits inside eight seconds end the run. | Distance and high score |
| Time Trials | Race 1,000 m on a fixed seed. Each clean row adds 1% flow, or 2% with a kite, up to 9%. Each hit clears flow, briefly slows the runner and adds two seconds. | Fastest adjusted time and a translucent ghost |
| Sudden Death Rush | Race at elevated speed. One hit ends your run from the start. | Placement, then survival time and kites |
| Solo Practice | Learn the first three moves, then run the full course. | Survival time and kites |

Free Run awards ten points per metre and 100 points per kite times the current multiplier. Every third consecutive kite increases the multiplier by one, up to 5×. Missing a kite resets the streak. The first trolley appears after 820 m in Free Run and after 35 seconds on other eligible courses. Listen for a two-part horn and watch for twin amber lamps. Move sideways to avoid the trolley. For a crate followed immediately by a low beam, jump, then swipe down after crossing the crate.

| Difficulty | Starting speed in Classic | Gold | Silver | Bronze |
| --- | --- | --- | --- | --- |
| Standard | 14 m/s | 53.50 s | 57.50 s | 63.00 s |
| Hard | 16 m/s | 47.80 s | 51.50 s | 57.00 s |
| Pro | 18 m/s | 43.60 s | 47.00 s | 53.00 s |

Hunter pursues kite lines, Clutch anticipates forced lane changes and takes fewer risks late in the race, and All-rounder balances the two approaches. All three use the same lane-change and jump rules as a human runner.

## Play together

Use Node.js 22.13 or newer. Run these commands from the project folder.

```sh
cd server
npm ci
npm run build
npm start
```

On the computer, open http://localhost:8080. On phones connected to the same network, use the computer's LAN address with port 8080. All players need to reach the same server. Client isolation on guest networks or a blocked incoming port can prevent access.

1. Choose Knockout or Rush. Tap the **4P room** control and choose two, three or four seats. The host can enable **Fill empty seats with bots**, change difficulty or enable Signal vote in Knockout. Ready up again after changing room settings. On the offline page the size control sets the number of local rivals.
2. Friends open the shared link or tap **Join code**, enter the code and choose **Join room**. Leave the room to return to local rivals.
3. Swipe the runner or use the arrows to choose Aarav, Riya, Kabir, Zoya or Dev. Everyone has the same movement and hitboxes. Set a 2–14 character display name under **Name**. Tap a friend's seat to see their clothes, hat and trail. The host authorizes the start. Once all required seats are ready the countdown begins. Tap the waiting button to undo Ready.
4. After capture, tap a living runner's badge, **Prev** or **Next** to watch their race. Use **Results** for live standings. Choose **Rematch** on each phone to keep the room. Leaving while still racing forfeits the match. A lost socket has five seconds to reclaim its seat while the simulation continues.

### Racing together

In Knockout and Rush, the solid runner is the one to watch. Translucent rivals can pass through you. Each seat has its own hazards and kites, so a rival may jump on a clear lane. A pulsing red name means the patrol is chasing that runner. Settings → Rival ghosts lets you choose On, Subtle or Off. This preference leaves the Time Trials personal best replay alone.

After capture the reason appears at the top for 2.5 seconds. The spectator controls sit at the bottom above the phone's safe area. Switching changes the solid runner, visible obstacles, pickups, power timer and signature color dot together. All seats start together in the middle lane at GO. Ghost depth and live standings use metres from the same simulation tick. Seat letters break equal-distance ties. A normal hit in Knockout slows the runner to 60% pace for eight ticks (0.4 seconds). The lost ground persists. Overlapping ghosts fade to keep the runner visible.

### Production hosting

Build in `server/` with development dependencies installed. The build generates the only two public assets in `dist/client/` and embeds the same JavaScript in `KITE-RAIL.html`. Publish only those two assets for static hosting. The server imports shared rules privately, so the runtime still needs the project files. Never expose the repository as a static web root. The production server reads the release into memory at startup. Rebuild and restart to update it.

Run one server process for the in-memory room registry. By default it listens on all interfaces on port 8080. Set `HOST=127.0.0.1` for a local-only server. For Render use `npm ci --include=dev && npm run build` as the build command and `npm start` at runtime with `server/` as the working directory. For public hosting set `ORIGIN` to the exact HTTPS game origin without a trailing slash. Forward Socket.IO polling and upgrades at `/socket.io/` and the legacy WebSocket upgrade at `/`. HTTPS uses secure WebSockets. Keep the proxy timeout above the heartbeat interval. Enable `TRUST_PROXY=1` only behind an exclusive reverse proxy that appends or overwrites the final client address in X-Forwarded-For. Direct connections otherwise use the socket address.

Hosted play uses the same host for room connections. A same-host `?server=wss://your-host/` selects the legacy WebSocket protocol. The standalone file defaults to offline play. For multiplayer open the hosted link. File origins are opaque and the server rejects them by default.

The defaults allow 48 rooms, 192 connections in total and 16 per IP across both transports. Idle lobbies expire after 15 minutes. Lower the limits with `MAX_ROOMS`, `MAX_CONNECTIONS_PER_IP` and `ROOM_IDLE_MS`. The server refuses new rooms above 384 MiB resident memory. Monitor real traffic and keep asset builds separate from gameplay. A process restart clears rooms. The server determines race progress and awards from inputs. Cosmetic IDs are checked against the catalog, but local unlocks and wallet data are device saves. Obfuscation makes source harder to read. Keep secrets on the server.


## Controls and scoring

Swipe left or right to change lanes, up to vault crates and down to slide under yellow beams. Down also cancels a jump. Red barricades require changing lanes. Keyboard controls use WASD, arrows and Space. Escape opens the pause menu. Local play pauses in the background. The online referee keeps ticking.

The first hit in Knockout brings patrol close for eight seconds. Another hit while warned captures you. After 80 seconds a single unprotected hit ends your run. After 90 seconds the chase keeps tightening until one runner survives. Simultaneous captures are ranked by fewer hits, then more kites, with equal scores sharing place.

Jump striped rails and broken sleepers. Slide under gantries. Read each lane of a split gate separately. Avoid freight cars or take a marked ramp for a rooftop coin line. Jump between roof segments or drop to the rails. Dodge oncoming trolleys sideways.

**Kite Surge** smashes hazards for five seconds and eases back to normal speed. **Spring Kicks** boosts jumps for eight seconds and can clear high walls. **Coin Magnet** collects across all lanes for eight seconds. **Kite Shield** absorbs one hit. Different powers stack, and another pickup of the same kind refreshes its timer. Time Trials allow the magnet to keep sprint timing comparable.

**Kite Coins** are earned locally. Each race awards collected coins and one per full second survived. Multiplayer placements add 60, 35, 20 or 10 coins. Leaving spectate early banks your reward. **Store** previews each item before purchase. **Daily** uses local calendar dates and unlocks the Crown of Kites on day seven. Gear and names are shared with room members. Coins, inventory, daily streaks and records stay in that browser's storage.

**Store → Emotes** lets you watch all seven moves before buying. Champion Fist Pump is free. A purchase equips the move immediately, and switching back to an owned move costs nothing. The referee checks the selected ID against the emote catalog and locks it into the race snapshot. The coin balance and ownership list remain local, as with hats and trails.

In Knockout and Rush the podium shows each runner's name, finish rank and celebration. Fourth place catches their breath before dancing. Expand **Race timeline** for the full results and **Change runner**. Lobby and Rematch remain in the rewards panel.

Practice opens with a crate, a beam and a lane barrier at 4, 8.5 and 13 seconds. First-run hints fade after two successful moves. Swipes need 24 pixels on the dominant axis. Early inputs stay queued for up to 180 ms. Settings control music, SFX, wind ambience, vibration where supported, camera shake, graphics and FPS.

## Festival soundtrack

Tap or press a key to unlock the sound. The speaker button mutes and restores the mix. Music and SFX have separate switches and volume sliders in Settings. Returning a slider to zero mutes that channel while keeping the last nonzero volume for its switch.

The original score in `client/music.js` synthesizes an eight-bar 104 BPM lobby groove, a 16-bar 132 BPM run theme, a synchronized chase layer and a reward fanfare. A one-time worker prepares the samples locally. Web Audio mixes the layers during patrol, Surge and Sudden Death, and ducks the score on pause and capture. Both builds run without fetching audio files.

From `server`, run `node festival-test.mjs` and `node festival-test.mjs --offline` for Chrome audio, settings and spectating checks. Run `node endurance.mjs` separately to measure the renderer with music playing.

With Signal vote enabled, hold the left lane for jumps, center to abstain or right for slides when the vote ends at 38 seconds. A tie uses the room preset. The next two sections use the winning action.

## Implementation

- client/course.js and client/rules.js implement deterministic seat courses, movement, hazards and ranking. Seat A retains the match seed. B, C and D use distinct offsets mixed into that seed. All share the speed curve, difficulty and vote result. Simulation ticks are 50 ms. The 14-section generator reserves at least 27 ticks between sections before the endless phase and at least 24 thereafter. The shortest combination gives 10 ticks between a crate and a beam. The validator checks sight distance, recovery and lane-change costs. client/ai.js scores paths through the next three clusters of each bot's course. client/records.js handles bests, medals, splits and ghost timing.
- client/scene.js controls the WebGL 2 scene. Bridge sections and lamp pairs wrap at 12 and 30 metres. Hardware, buildings, kites, runner parts and obstacles use shared instance buffers. client/textures.js generates surface maps and packs ambient occlusion, roughness and metalness in RGB. client/effects.js runs point-particle physics and extrudes ribbon histories on the GPU.
- client/finish.js draws the scene into a linear render target, using half floats where supported. A separable bright pass feeds a single ACES display transform with a warm-to-cool grade. The performance counter includes the shadow pass and all fullscreen draws.

### Rendering presets

| Preset | DPR ceiling | Clouds | Bloom width and height | Sun shadows | Burst particles |
|---|---:|---|---:|---:|---:|
| Ultra | 2.0 | 12 steps | 50% | 1024 | 144 |
| Balanced | 1.35 | 6 steps | 37.5% | 512 | 90 |
| 60 FPS | 1.1 | 2 noise octaves | Off | Off | 42 |

Balanced and 60 FPS can lower pixel density during sustained frame pressure. Speed blur only affects the sides of the screen and is disabled by Reduced screen shake & motion or the 60 FPS preset. Changing either restores your previous Speed blur preference when both overrides are clear.

Run `node render-test.mjs` from `server` for the offline graphics controls. With the server running, `node render-budget.mjs` checks preset resolutions, the mean draw budget during Pro Rush and the separation between presentation and match state. See [the renderer measurements](RENDERING.md) for current performance data.
- client/main.js, interface.js, input.js, net.js and audio.js handle UI, prediction, reconnects, gestures and original synthesized effects. The visual motion controller in motion.js reads simulation state. Runner identities and cosmetic bot choices live in roster.js.
- server/server.ts hosts client assets and runs the referee. Clients submit actions, never scores or world coordinates. The kr-4 protocol sends seat seeds, individual row cursors, gear, power states and live poses every second tick. A full snapshot at start or reconnect carries the base route. Clients reconstruct the remaining routes locally and reapply the vote. Private courses are visible to the client for spectator switching.
- client/rivals.js samples the shared motion controller between snapshots, using action ticks and the lane spring. Each rival uses one transparent Fresnel material, with instanced parts, no depth writes and no shadow casting. Capture and chase cues are local visual effects.

## Verification and packaging

With production running locally on port 8080, run `npm run qa:victory` from `server/` for store, room, podium and offline browser checks. For instrumented race positions and the full podium viewport sweep, start a loopback dev server on port 8082 and run `npm run qa:victory -- --dev`. The browser test injects its probes only into the development page.

See [v2 verification](V2-QA.md) for the tested flows and limitations. Run `node v2-check.mjs` and `node v2-check.mjs --offline` from `server` to check custom names, daily claims, store purchases, room sizes, capture, spectating and payouts.

For automated browser QA, start `npm run dev` on loopback port 8080 and a separate production server with `PORT=8091 HOST=127.0.0.1 npm start` (PowerShell users can set those environment variables before starting). The explicit dev command enables raw module access for rendering and latency probes on loopback only. It cannot be used in production mode. Run `npm run qa:release` against production to inspect Chrome network traffic, script sources, audio contexts and offline loading. Run `npm run qa:browser` to execute the browser and multiplayer scripts in sequence. Results are in `test-output/browser-suite.log`.

From server, run npm run check for TypeScript and npm test for deterministic rule tests and a real four-socket match on a temporary loopback port. With the server running, npm run smoke uses installed Chrome via Playwright. Run npm run build to regenerate the standalone file, then node offline-test.mjs to exercise it with networking disabled. Browser tests write screenshots under test-output.

Run `node socket-io-test.mjs` against the running server for four Socket.IO players, polling, movement synchronization and seat recovery. Both transports share the same rooms and referee. Socket.IO exchanges game packets on the rail event. When upgrading socket.io-client, refresh the ESM bundle and license in client/vendor before rebuilding. Run `node ux-test.mjs` for Chrome viewport, control, audio and practice checks and `node room-ux.mjs` for a browser match against three WebSocket peers. Run `node control-test.mjs` to check sharing with simulated clipboard and share services, joining errors, restart and runner transitions. Run `node profile.mjs` for short renderer samples or `node endurance.mjs` for a two-minute run. Run performance checks separately from other browser work.

Run `node modes-test.mjs` and `node modes-test.mjs --offline` for all-mode touch, clock, replay and DevTools checks. Run `node visual-check.mjs` for controlled hazard and lighting captures and `node scenery-test.mjs` for river and skyline checks.

Client vendor assets include Three.js and Socket.IO under MIT and Barlow under the SIL Open Font License. Their licenses are in client/vendor. The title illustration is original generated artwork. The gameplay scene is constructed at runtime. Physical-device frame rates, thermal throttling, network latency and Safari behavior need device testing before public release.
