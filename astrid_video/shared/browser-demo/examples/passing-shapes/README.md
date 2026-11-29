# Passing Shapes public example

This fixture is copied from `banodoco/astrid-marketing` commit
`4605b21594f594d280da7280f6f0bb11a74b2b9d`, path
`projects/astrid-extension-showcase/importable/demos/passing-shapes/definition.ts`
(blob `60540b3ff2728f3ef9f174e133d301facfd12334`). The fixture refers to the
App-bundled `/astrid/light-study/passing-shapes.mp4`; no media is copied here.

Run it with the App Demo launcher:

```sh
ASTRID_DEMO_BROWSER=chromium \
ASTRID_DEMO_FIXTURES="$PWD/astrid_video/shared/browser-demo/examples" \
  astrid_video/shared/browser-demo/local.sh "$APP" "$OUT/passing-shapes" full \
  --demo passing-shapes
```

See [the director example](../../../../docs/references/example-app-demo.yaml) and
[storyboard](../../../../docs/references/example-app-demo-storyboard.md) for the
modern cue grammar. This copied fixture keeps the donor's legacy beat grammar,
source frame rate and transcript panel/lane intact.
