---
name: demonstrating-astrid-app
description: Film a scripted edit, conversation or playback sequence in the real Astrid App using the local App Demo recorder.
---

# Demonstrating Astrid App

Use one mounted editor and a fixture workspace when the viewer needs to see how to do something in Astrid. Keep the native controls visible long enough to connect the request, the change on the timeline and the result in the player. Identify authored conversation, analysis and results as fixtures where viewers could mistake them for a live operation.

1. Choose the edit and its evidence. Use local media with the correct durations and select a sparse starting state if the audience needs to see clips arrive. Use an inline workspace, an exported timeline or the bundled Light Study example. Run `inspect` to find real track, clip, asset and anchor IDs. [App Demo reference](../../references/app-demo.md)
2. Write `<fixtures>/<id>/definition.ts`. Set the film length, canvas and fps. Give each pose a destination, and target a spotlight only when a particular control or lane matters. Omit pose titles to show the uncaptioned App. [Director grammar and editable example](../../references/app-demo.md#write-a-definition) · [Schema](../../../shared/scene/app-demo.schema.json)
3. Schedule prompt typing, streamed replies and each action's outcome. Place timeline revisions on the film clock and use clip IDs and asset keys from the workspace. Schedule the real player to cross the cut so the viewer can see the edit land.
4. Use `serve` to check the mounted workspace and its controls. Run the cues with `smoke` to see each beat at its midpoint, or capture with `full` into an empty directory. Review the storyboard, full-density frames and timing summary. Read the receipt for the source revisions, frame observations and silent-media omissions. Check both successful and failed actions in the footage. [Commands and outputs](../../references/app-demo.md#run-a-capture)
5. Use the silent capture in the edit and add its audio there. The offline project runner can reuse the capture while the surrounding scenes change. [Multi-scene example](../../../../tests/packs/astrid_video/preview/examples/app-demo-project/README.md)
