# Passing Shapes storyboard

This is a compact director example for the public Passing Shapes fixture in
`astrid_video/shared/browser-demo/examples/passing-shapes/definition.ts`. The fixture itself
is copied from Astrid Marketing commit `4605b21594f594d280da7280f6f0bb11a74b2b9d`
and uses the App-bundled light-study footage.

| Time | App view | Director cue |
| --- | --- | --- |
| 0–4 s | Describe the motion | Establish the real editor and start playback. |
| 1–2.5 s | Composer | Type the prompt, “Describe how the shapes move.” |
| 2–4 s | Conversation | Show the timeline inspection action completing. |
| 3–5.5 s | Conversation | Stream the short description of the passing shapes. |
| 4–4.8 s | Preview | Spotlight the measured `player.media` anchor. |
| 4–12 s | Compact editor | Hold the real preview while the footage finishes. |

`example-app-demo.yaml` is a modern director sketch using the bundled
`light-study-v1` workspace reference. Resolve that reference with the browser
workspace loader before compiling it. The public fixture remains the captured
consumer input.
