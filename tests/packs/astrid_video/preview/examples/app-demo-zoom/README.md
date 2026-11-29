A bounded modern derivative of the Passing Shapes workspace exercises the camera while the public legacy example lacks capture sidecars. Copy this directory to an empty project root, make a silent soundtrack, and render:

```sh
mkdir -p "$OUT"
cp -R tests/packs/astrid_video/preview/examples/app-demo-zoom/. "$OUT/"
mkdir -p "$OUT/assets"
ffmpeg -v error -y -f lavfi -i anullsrc=r=48000:cl=stereo -t 5 "$OUT/assets/audio.wav"
ASTRID_DEMO_BROWSER=chromium ASTRID_APP_CHECKOUT="$APP" python tests/packs/astrid_video/preview/render_project.py "$OUT/project.json" --root "$OUT"
```
