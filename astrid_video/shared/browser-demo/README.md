# Capture an Astrid App demo locally

Use `local.sh APP OUTPUT inspect|serve|smoke|full` from the pack source checkout. The launcher starts Vite on localhost, mounts the real Astrid editor with a fixture and records it in Chromium. Use `--demo ID` with `ASTRID_DEMO_FIXTURES`, or `--timeline FILE.astrid` for an exported timeline. The reference includes setup, copyable commands and a complete directed scene. [App Demo](../../docs/references/app-demo.md)

Modern scripts use `duration`, `poses` and optional conversation, timeline edits and playback. Set `ASTRID_DEMO_STEPPED_CLOCK=1` when capturing a named modern demo. The modern player observation supports empty and image-only intervals. Older `views`/`beats` scripts default to seek-based capture. Their stepped path requires presented video. For either stepped path, give each take an empty output directory. [Capture limits](../../docs/references/app-demo.md#capture-limits)

The marketing showcase supplies its own fixtures and pinned revisions. [Marketing showcase](https://github.com/banodoco/astrid-marketing/tree/main/projects/astrid-extension-showcase/importable)
