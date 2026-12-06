# App Demo

Film a task in the real Astrid editor. A local Chromium session mounts one App workspace, applies edits in memory and records the actual chat pane, panels, timeline and player. The resulting silent MP4 is footage for an edit. The fixture supplies the conversation, tool results and media. A displayed tool call represents an authored event.

## Run a capture

Start in the `poms_packs` source checkout. Use Node 22.16+, Python 3 with Pillow 10.1+, FFmpeg with libx264 and FFV1, ffprobe, and fontconfig. Use the paired Astrid App revision `9b21e3308854df9c156adaf758fba5b788af5d43` for this quickstart. All demos require the version 1 App controller contract. Modern captures also require preview observation, edit delivery and the patch audit introduced at `1d4e0fc5a2ae2a02630b15bca131a30663cf44fd`. Legacy `views`/`beats` fixtures can still use the earlier version 1 controller without the patch audit. Allow space for the full-density PNG frames.

```sh
APP=/absolute/path/to/astrid-app
OUT=$(mktemp -d)
npm --prefix "$APP" ci --legacy-peer-deps
(cd "$APP" && npx playwright install chromium)
export ASTRID_CHECKOUT="$APP/vendor/astrid-browser"
export ASTRID_PUBLIC_CHECKOUT="$ASTRID_CHECKOUT"
export ASTRID_DEMO_BROWSER=chromium
export ASTRID_DEMO_STEPPED_CLOCK=1
export ASTRID_DEMO_FIXTURES="$PWD/tests/packs/astrid_video/preview/examples/app-demo-project/fixtures"
launcher=astrid_video/shared/browser-demo/local.sh

"$launcher" "$APP" "$OUT/inventory" inspect --demo demo
"$launcher" "$APP" "$OUT/take-1" full --demo demo
```

This fixture produces `$OUT/take-1/full/demo.mp4` at 1600 × 900, 24 fps. Use `serve` and open the printed URL to inspect the mounted workspace and its controls. To run the cues and save a still at the midpoint of each beat, use `smoke`. A full capture runs smoke before recording every frame. Each stepped smoke or full capture needs a fresh empty output directory. `--theme light` and `--hide-chat` control presentation. `ASTRID_DEMO_PORT` selects the local Vite port (default 2222). Google Chrome is the launcher's default browser when the browser override is unset. Where the App's Playwright expects a different browser build than the machine has (for example a pre-installed Chromium), set `ASTRID_DEMO_EXECUTABLE` to that browser's executable instead of running `npx playwright install`. Output filenames must be lowercase kebab-case (`opening-shot.mp4`).

## Choose a workspace

| Input | How to use it |
| --- | --- |
| Inline fixture | Supply project and timeline identities plus `seed.config` and `seed.registry.assets` in `workspace`. The example below includes a track, trim and file-backed media. Paths beginning with `/` resolve under the App's `public/`. Other media paths resolve inside the fixture directory. |
| App homepage bundle | Set `workspace: {example: 'light-study-v1'}` in the definition. The loader takes its timeline and asset registry from the App checkout. |
| Exported timeline | Set `workspace: {archive: 'cut.astrid'}` and place the archive in the fixture directory, or capture a window directly with the command below. The browser reads an `astrid.timeline/1` archive and verifies embedded media digests before mounting its parent timeline. |

```sh
"$launcher" "$APP" "$OUT/archive-inventory" inspect --timeline /path/to/cut.astrid
"$launcher" "$APP" "$OUT/archive-take" full --timeline /path/to/cut.astrid --start 0 --seconds 6
```

For a direct archive capture, omitting the window captures up to the first six seconds. Explicit windows must fit the timeline. `inspect` prints JSON with tracks, clip IDs, tracks, starts, durations and asset IDs, asset SHA-256 values where file-backed, and targetable anchor names. Use these identifiers in the script. Inspect lists the authored workspace before the silent capture projection.

## Write a definition

Create `<fixtures>/<id>/definition.ts` with a default export. The directory name and `id` must match and use lowercase letters, digits and single hyphens between words. Set `ASTRID_DEMO_FIXTURES` to the parent directory and pass `--demo <id>`. A modern definition uses `duration` and `poses`. Modern captures require `ASTRID_DEMO_STEPPED_CLOCK=1` (selected automatically for direct archives and project-runner captures). Existing definitions using `source`, `views` and `beats` use a separate director and default to seek-based capture. Keep the two grammars separate. [Structural schema](../../shared/scene/app-demo.schema.json)

For example, save this as `rough-cut/definition.ts`. The editor types a request, shows a reply and two overlapping actions, trims the cut, then plays it.

```ts
export default {
  id: 'rough-cut', title: 'Tighten a cut',
  fps: 24, duration: 8, canvas: {width: 1600, height: 900},
  workspace: {
    id: 'studio', projectName: 'Shape study', timelineId: 'cut', timelineName: 'Rough cut',
    seed: {
      config: {
        output: {resolution: '1280x720', fps: 30, file: 'cut.mp4'},
        tracks: [{id: 'film', kind: 'visual', label: 'Film', scale: 1, fit: 'contain',
          opacity: 1, blendMode: 'normal'}],
        clips: [{id: 'opening', track: 'film', clipType: 'media', label: 'Opening',
          at: 0, from: 0, to: 4, asset: 'shapes'}],
      },
      registry: {assets: {
        shapes: {file: '/astrid/light-study/passing-shapes.mp4', filename: 'Passing shapes.mp4',
          type: 'video/mp4', duration: 12, resolution: '1280x720'},
      }},
    },
  },
  panels: {inspector: 'host:properties'},
  poses: [{name: 'The cut', at: 0, layout: 'dock', panel: 'inspector', lanes: []}],
  chat: {
    seed: 7,
    messages: [
      {id: 'ask', role: 'user', at: 0.25, duration: 1, text: 'Tighten the opening.'},
      {id: 'reply', role: 'assistant', at: 1.5, duration: 1.5, text: 'I’ll trim it to three seconds.'},
    ],
    actions: [
      {id: 'trim', name: 'Trim opening', start: 3, end: 5, status: 'done', result: 'Three seconds.'},
      {id: 'lookup', name: 'Find alternate', start: 3.5, end: 4.5, status: 'failed', result: 'No alternate take.'},
    ],
  },
  timeline: {revisions: [{at: 4, duration: 1, clips: [{id: 'opening', duration: 3}]}]},
  playback: [{at: 5, action: 'play'}],
};
```

**Framing.** The film contains `round(duration × fps)` output frames. `canvas` sets the encoded size. `deviceScaleFactor` sets the browser capture density and defaults to 2 in stepped mode. Pose `at` is the arrival in film seconds. `transition: {duration: 0.5}` begins the move half a second before arrival (default 0.8 seconds). Pose arrivals must increase, and each transition must fit after the previous arrival. Choose `layout: 'dock'` or `'compact'`, a declared panel key and an array of lane keys. `name` labels the storyboard. Only an explicit pose `title` adds a heading to the encoded frame. To draw attention to the inspector, add `accents: [{at: 1, target: 'panel', effect: 'spotlight', duration: 0.75}]`. Keep the target visible for the whole cue. Spotlights on different targets cannot overlap.

**Panels and lanes.** Map local keys to App panel IDs. The inspector is `host:properties`. For the transcript, declare `nativeExtensions: ['haus.astrid.transcript-lane']`, map a panel key to `haus.astrid.transcript-lane:transcript-lane-panel`, and use `lanes: {words: {kindId: 'astrid.transcript', transcript: true}}`. Add `profiles: {shapes: {transcript: {segments: [{start: 0, end: 2, text: 'The shapes pass.'}]}}}` inside the example workspace to seed the asset's transcript. A pose can then enable `lanes: ['words']`. Anchors include `panel`, `preview`, `player.media` and `lane.<key>`. A registered name still needs a visible anchor at capture time.

**Conversation.** Message and action IDs must be unique across the conversation. A user message types into the composer and sends at the end of its duration. Assistant text streams in seeded bursts. Actions may overlap and pair to their result by ID. Use `done` or `failed` for a terminal result and `running` without a result for an unfinished call. Each action requires `end > start`, including a running call. Keep message and action endpoints at or before the last sampled output frame. Two user prompts cannot occupy the composer at once. The App has no waiting presentation for this cue set.

**Timeline.** Workspace clips describe the loaded edit. An optional `timeline.buildUp` replays how they arrive. Use `{}` to start empty and add clips by timeline start, breaking ties by ID. Use `{initial: ['opening'], order: ['detail', 'ending']}` to retain the opening and choose the remaining order. When specifying both lists, include each workspace clip exactly once. With two or more arriving clips, allow up to 3.2 seconds before the first revision. The model accepts 1–8 tracks, 1–16 clips and up to 32 ordered, non-overlapping revisions. Each revision's outer `at` and `duration` place the edit in the film. Inside `clips`, `at` moves a clip to a timeline time, `duration` trims its timeline length, and `asset` names a replacement registry key. Group simultaneous moves in one revision. Move and trim interpolate on the workspace frame grid, and the asset switches at the end. The director derives stable patch IDs for changed states. A label edit, an edit the App would drop, unsupported canonical timing revisions or a build-up the App cannot reconstruct fail preflight.

**Playback.** Start paused. Schedule `play`, `pause` and `{at: 6, action: 'seek', to: 1.5}` in film-time order. The seek destination is in workspace seconds. The workspace fps can differ from the film fps. An explicit seek starts a new source time reference. To play across two clips, place them end-to-end on the visual track and leave enough film time after `play` to cross their boundary. For example, `{id: 'detail', track: 'film', clipType: 'media', at: 4, from: 5, to: 7, asset: 'shapes'}` places two seconds of the source directly after the four-second opening. Add `{id: 'detail', at: 3}` to the same revision that trims the opening to three seconds to keep the cut closed.

For a film using the bundled Lantern Valley footage, the App serves its media under `/astrid/onboarding/lantern-valley-14s-v1/`. For example, the flight is `64b582473e2a003b3f12a73fcdee4df9b7e5481e8c139ff5a86f158a041b1851.mp4` (14 seconds, 1344 × 768, 24 fps). The guide is `f6829f7778fb9fdcda9159635a0444b81a6769e9518d326607fbd403e77c0ed2.mp4` (14 seconds, 1280 × 720, 30 fps). Use the directory plus filename in the registry with `type: 'video/mp4'`. These files can play as ordinary media without activating a Three.js scene.

## Review and edit

A modern full capture writes these files beneath the chosen output directory.

| File | Use |
| --- | --- |
| `smoke/smoke-receipt.json` and midpoint stills | Review panel and lane visibility, workspace identity, and observed player and delivery frames. |
| `full/<id>.mp4`, `full/intermediate.mkv` | Review the H.264 deliverable or use the lossless FFV1 intermediate in the next edit. Set `outputFile` to a lowercase, hyphenated MP4 filename to override the movie name. |
| `full/storyboard.png`, `full/timing-summary.json` | Review each pose at arrival, and check frame numbers for transitions and accents. |
| `full/anchors.json`, `full/frames/` | Inspect visible DOM boxes on each frame in logical canvas coordinates, and the full-density PNGs. |
| `full/receipt.json`, `full/compiled-project.json`, `full/ffprobe.json` | Inspect App and pack commits, per-frame source position and snapshot, the compiled cues, capture limits and measured media dimensions, fps and frame count. |

A scripted conversation is director-authored; live assistant or tool outcomes are not reproduced. Real-App chat comparison is unavailable because local Runtime chat returns 503 without external model activity. Scripted-chat capture receipts record this limit.

In modern smoke and full receipts, `patchAudit` records the App’s patch IDs and outcomes with their output frames. Use it to check that each edit was applied once. With scripted chat visible, `actionAudit` records each change of displayed tool status with the action ID, frame, state and displayed text.

To check repeatability, run the same full capture into another empty directory and compare `full/frames` with `node astrid_video/shared/browser-demo/compare-frames.mjs FIRST/full/frames SECOND/full/frames`. Read `vite.log` and the capture phase's `diagnostics.json` if a capture fails.

For a multi-scene film, use an `app-demo` row with `demo` and `fixtures` in the project manifest and set `ASTRID_APP_CHECKOUT` to a clean App checkout. Match the project width, height, fps and scene frame count. The runner uses the intermediate and caches the capture by spec, resolved workspace, fixture and asset contents, App and pack commits, and capture source. Changing only a later scene reuses the capture, after the runner verifies receipt and sidecar hashes. A missing or changed required sidecar fails verification. The row uses an ordinary cut and does not accept a generated entry boundary. The example supplies a 24-frame App shot and a 24-frame Agent at Work shot. Its copy command creates a project directory. If you used the setup above, set `OUT="$OUT/mixed-project"` before following the example so the copy creates that new child and places `project.json` directly inside it. [Runnable project](../../../tests/packs/astrid_video/preview/examples/app-demo-project/README.md)

## Capture limits

- Stepped capture stages a silent workspace. It omits audio tracks, audio-only clips and their edit cues, strips audio streams from staged video copies, and verifies the resulting streams. `audioFreeCapture` in the receipts records omitted tracks, clips, cues and assets, and the original and capture digests and stream metadata for prepared videos. A visual clip cannot change to or from an omitted audio-only asset. Add the soundtrack in the edit.
- Modern readiness checks the App's reported player frame, delivery generation and expected visible media, including empty and image-only intervals. Visible video must also present the expected frame. Legacy stepped fixtures require presented video. A stale frame or undelivered edit aborts capture.
- Child iframes are unsupported in stepped mode. The recorder watches frame events and takes a final frame-tree snapshot. This guard is empirical. The Lantern Valley showcase's opaque sandbox scene has no qualified stepped clock. String timer handlers, Runtime or off-origin requests, capture-page redirects and CSP violations also fail the stepped capture.
- Archive workspaces can contain several assets, each with at most one transcript source. Multiple transcript sources for the same asset are ambiguous. Shot placements, missing or mismatched embedded media, unavailable elements and unavailable pinned revisions fail preflight.
- In modern stepped capture, an animation created by a timer between sampled frames can start up to one frame late. An initially paused animation remains frozen if later played. Arbitrary animation controls during capture are not supported.
- The host rejects `frame-overlay` and `end-spanning-layer` because their nested media lacks readiness markers. Standalone animation wrappers `slide-up`, `fade`, `fade-up`, `scale-in`, `slide-left` and `type-on` fail preflight because of App registry render errors. Visible media using other transitions or animations also needs a supported visibility check.
- The preview's first-frame cover can remain opaque during startup. Ten controlled full captures at pack `959ff51` had zero such failures. An earlier capture failed with `Preload readiness failed at source frame 10` while the cover remained opaque. Only the project runner attempts one clean retry when preload diagnostics identify an opaque cover, the player frame and decoded marker match, and all other readiness checks pass. A successful retry records the first failure in `captureRetry`.
- Run the launcher from the source checkout. Moving it into the packaged payload is deferred until a configured native host can verify installation and the receiving build. Native capture or export through an installed pack remains unverified.
