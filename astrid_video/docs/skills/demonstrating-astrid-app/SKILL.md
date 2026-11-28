---
name: demonstrating-astrid-app
description: Direct cinematic demonstrations of the real Astrid application with fixture-backed creative tools, persistent views, semantic actions and moving focus. Use the App-owned browser demo host; full capture qualification remains separate from installed effects.
---

# Demonstrating Astrid App

**Spoof the data. Extend the tools. Never duplicate the interface.** Use the actual Astrid App code and build, with its original logo/icons, typography, colours, app frame, header, sidebar, toolbar, timeline, player, bottom controls, and dock. Do not copy these into an Astrid Video renderer or maintain independent app CSS. A marketing demo without its editorial heading and spotlight must be indistinguishable from the corresponding ordinary Astrid app view.

Read [native app demo integration](../../references/app-demo-integration.md), [visual language](../../references/visual-language.md), [motion language](../../references/motion-language.md), and [shared scene foundation](../../references/scene-boundaries.md).

## Import the real App

Use the candidate [App-owned mount entry](https://github.com/banodoco/astrid-app/tree/importable-app-demo/src/app/demo), not a mock interface or a patched App route. The [first importing project](https://github.com/banodoco/astrid-marketing/tree/importable-extension-showcase/projects/astrid-extension-showcase/importable) supplies its workspace and trusted extension objects to `mountAstridDemo`, which owns the native frame, runtime provider, project fixture ports and one retained editor/player. The ordinary App Vite build resolves the actual App code, styles and assets. Keep the film director and source clocks in Astrid Video; no HTTP fake Runtime is needed. These branches are source candidates, not a qualified release. Pin reviewed commits and prove all settled destinations before full capture.

Use the local showcase launcher as the starting point for another demonstration. Supply the pinned App and pack checkouts. `local.sh APP PACK OUTPUT serve` starts the interactive App through Vite. `smoke` captures the eleven settled destinations in Chromium. `full` runs smoke first, then captures and encodes the film with per-frame receipts. Use the resulting MP4 as ordinary footage in an Astrid Video edit. [Local showcase launcher](https://github.com/banodoco/astrid-marketing/tree/importable-extension-showcase/projects/astrid-extension-showcase/importable#launch-and-render)

## Author in five layers

- **Workspace:** mount one real editor, project and timeline. Prepared media and simulated data are legitimate; identify synthetic analysis and outputs as fixtures. Keep the presentation frame clock separate from the source playhead.
- **Module:** register genuine extension panels, typed data lanes and clip renderers wherever the SDK supports them. Where whole-player customization is not supported, use an explicitly demo-only host adapter. Keep actual preview chrome and player mounted. A module owns its local content and semantic anchors, not app layout.
- **View:** describe a destination, visible modules and layout intent; never remount the workspace just to change a view.
- **Beat:** choose a destination, heading, duration, transition, anchored focus and optional meaningful action. Use stable object identity, existing easing and a shared timeline for simultaneous actions.
- **Capture:** seek to exact source frames, wait for real readiness, measure semantic DOM anchors, drive focus and motion from the presentation frame clock and capture the app. Feed browser scene footage to the existing editorial renderer, with explicit source identities and clocks.

## First showcase

Use the nine-example sequence from Astrid Marketing. Three extension panels (transcript navigation, live Three.js controls, colour looks), three timeline views (transcription, musical beat map, motion analysis), three preview experiences (A/B wipe, variant wall, object tracking). Each has a half-second transition and 2.5-second hold. Introduce the whole editor and pull back to a combined workspace at the end. Headers are editorial, concise and outside the real application chrome. Use the onboarding tour's moving spotlight treatment, keep context visible, use sparse pixel accents only when they clarify a change. [Astrid Marketing showcase](https://github.com/banodoco/astrid-marketing/tree/importable-extension-showcase/projects/astrid-extension-showcase)

The prior standalone prototype is a choreography proof only. Its recreated UI was explicitly rejected for looking unlike Astrid. Do not use its shell, controls, fonts, styles, artificial camera guide, or rendered video as the final application demonstration. Preserve its beat sequence, director timing, semantic identities and capture/replay ideas; replace its host.

## Evidence gate

The first imported showcase passed local Chromium and MP4 review with eleven destinations, one retained player, zero Runtime or off-origin requests, and an encoded 728 frames at 24 fps. Colour, comparison, variant and tracking previews retain their prototype labels. Qualify the actual App components, SDK activation, player identity, synchronized media and lane positions, frame readiness, replay, visible anchors and final encoded duration for each new demonstration. Share presentation primitives and anchors between the interactive tour and the film director. [Qualification and launch instructions](https://github.com/banodoco/astrid-marketing/tree/importable-extension-showcase/projects/astrid-extension-showcase/importable)
