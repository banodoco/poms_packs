The film uses two captures under the owner's ruling. The unchanged public
Passing Shapes donor demonstrates the named transcript panel and words lane.
The separately named `moving-edit` derivative demonstrates the camera following
an authored clip move; it is not the public donor. The receipt identifies each
capture, scene and claim. `verify-film.mjs` checks every moving frame against the
captured track and confirms that the clip actually moved. The public fixture is
copied byte-for-byte from `astrid_video/shared/browser-demo/examples/passing-shapes`.

Copy this directory to a project root, create a silent soundtrack, and render:

```sh
mkdir -p "$OUT"
cp -R tests/packs/astrid_video/preview/examples/app-demo-zoom/. "$OUT/"
mkdir -p "$OUT/assets"
ffmpeg -v error -y -f lavfi -i anullsrc=r=48000:cl=stereo -t 12 "$OUT/assets/audio.wav"
ASTRID_DEMO_BROWSER=chromium ASTRID_APP_CHECKOUT="$APP" python tests/packs/astrid_video/preview/render_project.py "$OUT/project.json" --root "$OUT"
node --experimental-strip-types tests/packs/astrid_video/preview/examples/app-demo-zoom/verify-film.mjs "$OUT"
```
