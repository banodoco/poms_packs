Copy this directory to an empty project directory, generate a silent two-second
soundtrack, and render with the paired App checkout from the [App Demo quickstart](../../../../../../astrid_video/docs/references/app-demo.md#run-a-capture).

```sh
cp -R tests/packs/astrid_video/preview/examples/app-demo-project "$OUT"
mkdir -p "$OUT/assets"
ffmpeg -v error -y -f lavfi -i anullsrc=r=48000:cl=stereo -t 2 "$OUT/assets/audio.wav"
ASTRID_APP_CHECKOUT="$APP" python tests/packs/astrid_video/preview/render_project.py "$OUT/project.json" --root "$OUT"
```

Change `activity.json` and repeat the render to reuse the recorded App scene.
The runner requires TypeScript, FFmpeg and Python with Pillow, NumPy and OpenCV.
