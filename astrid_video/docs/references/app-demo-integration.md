# Real Astrid App demo integration — continuation checkpoint

Status: historical continuation checkpoint. The routed fake-Runtime candidate has since captured genuine App screenshots but failed before completing the film. Owner direction is now to reuse the homepage/browser embedding architecture for a directly importable full-App host. Read [the updated source investigation and implementation plan](importable-app-demo-host.md) first; the earlier route below is retained as historical evidence, not the preferred end state. No production UI change or new native rendering element is declared.

## Ownership

- **astrid-app:** real editor build, isolated fixture environment and narrowly scoped demo control/anchor seam. Do not add a second editor, weaken production extension gates, or alter the public homepage's read-only posture.
- **poms_packs/astrid_video:** authoring guidance, shared scene geometry and identities, timing, camera, capture adapter, editorial handoffs. Do not independently evolve a copy of App components or the shared scene math.
- **astrid-marketing:** sample media, fixture data, demo-only modules and authored project sequence, review notes and output.

## Verified source precedent

App main inspected at `cc1d48f016fde55ad6b0609c619d8a4bcec56823`; Video pack main `ae90e776613e7323ba5fa1f1330108d94157c2cf`. Refresh actual refs before modifying anything.

- [scripts/dev-editor.mjs](https://github.com/banodoco/astrid-app/blob/main/scripts/dev-editor.mjs) starts the real routed editor with an isolated fake Runtime and ephemeral saves. Prefer this route when matching full app chrome.
- [BrowserTourEditor](https://github.com/banodoco/astrid-app/blob/main/src/app/onboarding/BrowserTourEditor.tsx) uses AppFrame, AppMainContent, TimelineEditorShellCore, TimelineEditorCoreBody, actual project controls and TasksPaneSurface, with an in-memory provider. This is a second valid composition precedent when an isolated component host is a better fit.
- [Homepage mounted editor](https://github.com/banodoco/astrid-app/blob/main/src/pages/Home/PublicAstridMountedEditor.tsx) mounts genuine preview, inspector and timeline siblings with one runtime provider; the homepage disables mutation/live/export and should remain read-only.
- [Actual preview surface](https://github.com/banodoco/astrid-app/blob/main/src/tools/video-editor/components/PreviewPanel/useVideoEditorPreviewSurface.tsx) moves a persistent RemotionPreview portal between slots. [PreviewPanel](https://github.com/banodoco/astrid-app/blob/main/src/tools/video-editor/components/PreviewPanel/PreviewPanel.tsx) accepts an overlay. Do not claim arbitrary player replacement as a shipped extension API.
- [Extension contract](https://github.com/banodoco/astrid-app/blob/main/docs/video-editor/extension-author-contract.md): panel contribution + ctx.ui.registerRenderer; dataKind + ctx.dataKinds.register and replaceTransient; clipType; use public SDK for extension code. Built-in catalog contains Three.js and transcript. See app's dev transcript fixture; test-only query restrictions apply.
- [Tour anchors](https://github.com/banodoco/astrid-app/blob/main/src/tools/video-editor/tour/anchors.ts), [settled rects](https://github.com/banodoco/astrid-app/blob/main/src/tools/video-editor/tour/runner/useSettledRects.ts), and homepage [layout glide](https://github.com/banodoco/astrid-app/blob/main/src/pages/Home/usePublicAstridLayoutGlide.ts) establish measured destinations and moving spotlights; share reusable presentation primitives without importing the tour's script.
- Video pack's shared/scene/{primitives,objects,adapters,handoff,boundary}.ts and preview/render_project.py are existing owners for geometry, stable identity, and offline editorial assembly.

## Proposed boundary (not a shipped API)

A browser-backed scene adapter mounts a fixture workspace once; applies a view destination and action at a sampled frame; seeks the actual player to a source frame and waits for readiness; reads live semantic anchor bounds into the existing ObjectState/Snapshot contract; captures a browser frame; disposes all demo services. Film the actual DOM, not a screenshot sliced into moving layers. Keep transitions in shared geometry/easing; preserve actual player and module DOM identity, and synchronize all variant frames to the same source clock. Use real App components as far as possible, including the shared UI primitives in custom panels. Any private demo-only contribution adapter must be isolated from normal runtime projects and production builds. Do not allow a URL flag to grant authority over a real workspace.

## Delivery and test checklist

1. Obtain genuine full source checkouts, compatible Agent source/catalog and dependencies. Use the repo's documented development command; no fake build success. Capture a plain unmodified editor reference at the exact viewport/theme.
2. Build the fixture host and nine demos. Prefer existing transcript/Three.js contributions; use transient data for beat/motion lanes and prepared media for comparison/variant modes. Keep actual player transport and other chrome. Confirm real product support vs illustrative functionality.
3. Add frame-driven view changes and headings, anchor-based spotlight motion, and test mount identity, matching native chrome, non-overlapping bounds, actual seek readiness, stable source clocks, reset/replay, extension cleanup and no real workspace writes.
4. Render the 728-frame, 24 fps showcase from the actual app browser; inspect all eleven settled views and moving boundaries. Deliver MP4 and editable source/receipt; no assertion of native export unless actually proved.
5. Later, generalize the same presentation primitives for longer onboarding-style guided demonstrations.

Previous isolated prototype: 728 frames, 1600x900, 24 fps, 30.333333 s, five director tests pass; same synthetic video node across views, seek replay within tiny border antialiasing tolerance. These are not native App proofs. The original toolkit ZIP and MP4 are conversation attachments; the marketing repo retains the portable authoring checkpoint and archive hashes. The prior execution container cannot resolve github.com, but GitHub connector can read/write both repos. A fresh network-enabled work session should try the actual clone before choosing a hosted runner.
