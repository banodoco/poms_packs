# Capture an Astrid App demo locally

The launcher mounts the real Astrid App through `mountAstridDemo`. It stages a workspace and its media inside the App checkout, starts Vite on localhost, and captures the native editor in Chromium. The resulting MP4 can be used as footage in an Astrid Video edit.

## Setup

Use Node 22.16 or newer, Google Chrome, Python 3 with Pillow 10.1 or newer, and FFmpeg with `ffprobe` and `libx264`. The launcher was verified against Astrid App revision `8c594aa2452dcd2b6cb07e1feaf1ab58eac57fde`. Install that checkout's locked dependencies once.

```sh
npm --prefix /path/to/astrid-app ci --legacy-peer-deps
```

## Capture an exported timeline

Run this from the `poms_packs` checkout.

```sh
astrid_video/shared/browser-demo/local.sh /path/to/astrid-app /path/to/output full \
  --timeline /path/to/timeline.astrid --start 0 --seconds 6
```

Use `serve` to open the interactive editor at the printed URL, `smoke` to capture a settled still per clip, or `full` to run smoke and encode `full/timeline-archive.mp4`. Set `ASTRID_DEMO_HEADFUL=1` to watch Chrome capture or `ASTRID_DEMO_PORT` to change the port from 2222. Add `--theme light` or `--hide-chat` to change the presentation.

The launcher verifies the embedded media hash and preserves the timeline's authored cuts and trims. It supports `astrid.timeline/1` exports and a range covered by sequential clips from one embedded MP4 or WebM. The default range is up to six seconds from the start. Output is a silent screen recording. Shot placements, extension elements, archived transcripts and multi-asset playback are outside this first implementation.

## Capture authored fixtures

Set `ASTRID_DEMO_FIXTURES` to a directory containing `<id>/definition.ts` and select the fixture with `--demo ID`. A caller can set `ASTRID_DEMO_DEFAULT` to supply a default. The launcher stages [DemoDefinition](demo-types.ts) alongside the fixtures in the App checkout. A definition can include local media and provide its own `effects.tsx` and `capture.mjs` beside it.

The [Marketing showcase](https://github.com/banodoco/astrid-marketing/tree/main/projects/astrid-extension-showcase/importable) uses this interface with its own fixtures and pinned checkouts. Use a fresh output directory per run to retain screenshots, browser diagnostics and per-frame receipts. Capture fails if the App attempts a Runtime or off-origin request.

## Stepped playback capture

Set `ASTRID_DEMO_STEPPED_CLOCK=1` to use the stepped real-playback path. Without it, the launcher preserves the existing seek-based capture and output behavior. For example:

```sh
ASTRID_DEMO_STEPPED_CLOCK=1 ASTRID_DEMO_BROWSER=chromium \
  ASTRID_DEMO_FIXTURES=/path/to/demos \
  astrid_video/shared/browser-demo/local.sh /path/to/astrid-app /path/to/output full --demo passing-shapes
```

The stepped path preloads video clips and stops when an expected presented frame is missing or mismatched; video-free intervals fail closed. A definition may set `deviceScaleFactor`; it defaults to 2 in this mode. The retained frames have that density and the encoded output uses the definition's canvas dimensions. The stepped path uses a fixed wall-time origin and rejects any child frame, including opaque sandbox srcdoc scenes such as Lantern Valley. Those scenes are not qualified for stepped capture. The recorder retains existing Content Security Policies and records violations and frame attachment events, then checks a final frame-tree snapshot. Child-frame rejection is empirical and is not a guaranteed fail-closed boundary; support for Lantern Valley's stepped sandbox clock remains an open owner decision. Stepped capture requires a fresh empty output directory. The receipt covers the captured frames and presented video checks for this path; it does not establish deterministic behavior for unsupported sandbox scenes or arbitrary external browser environments.
