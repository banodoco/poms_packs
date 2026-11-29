# Passing Shapes storyboard

![Four captured beats from the public Passing Shapes fixture](example-app-demo-storyboard.jpg)

This is a compact director example for the public Passing Shapes fixture in
`astrid_video/shared/browser-demo/examples/passing-shapes/definition.ts`. The fixture itself
is copied from Astrid Marketing commit `4605b21594f594d280da7280f6f0bb11a74b2b9d`
and uses the App-bundled light-study footage.

| Time | App view | Director cue |
| --- | --- | --- |
| 0 s | Preview | Seek to the Passing Shapes clip at source time 8 s and start playback. |
| 8–12 s | Compact editor | Show the real Passing Shapes clip playing through its final four seconds. |
| 8.1–9.6 s | Composer | Type the prompt, “Describe how the shapes move.” |
| 9–10 s | Conversation | Show the timeline inspection action completing. |
| 10–11.5 s | Conversation | Stream the short description of the passing shapes. |
| 8.5–8.8 s | Preview | Spotlight the measured `player.media` anchor. |

`example-app-demo.yaml` is a modern director sketch using the bundled
`light-study-v1` workspace reference. Resolve that reference with the browser
workspace loader before compiling it. The public fixture remains the captured
consumer input.
