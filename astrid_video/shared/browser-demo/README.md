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

The browser reader verifies each embedded media hash and loads supported multi-asset `astrid.timeline/1` exports, including one transcript source per asset. The default range is up to six seconds from the start. Output is a silent screen recording. Multiple transcript sources for one asset, shot placements, and the `frame-overlay` and `end-spanning-layer` effects are rejected: the effects' nested media lacks readiness markers. Standalone `slide-up`, `fade`, `fade-up`, `scale-in`, `slide-left`, and `type-on` animation wrappers are also rejected because the App registry cannot render them with the current host adapter. Unsupported host elements also fail preflight. These limits follow the [host decision](https://github.com/banodoco/astrid-dev/issues/2141#issuecomment-7253921421) and the [animation decision](https://github.com/banodoco/astrid-dev/issues/2141#issuecomment-7254069758).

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

For stepped capture, the launcher prepares a separate silent workspace: it removes audio tracks and audio-only clips and makes verified video copies without audio streams. The source files remain unchanged. Receipts list omitted tracks, clips and cues, plus original and capture file digests and stream metadata; audio belongs in the later edit. A visual clip changing to or from an omitted audio-only asset is rejected.

The first-frame cover can remain opaque and fail readiness: a controlled set of ten full captures at pack `959ff51` had 0 failures; an earlier failure was `Preload readiness failed at source frame 10` with an opaque cover. The runner retries a whole capture once only when the recorded preload evidence matches that cover failure.
