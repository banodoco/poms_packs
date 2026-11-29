# Offline video projects: scaffold, primitives and reproducibility

How to build an Astrid explainer like *Into the Minkhole* (`astrid-marketing/projects/into-the-minkhole/v17`) without re-deriving the pattern. Creative choices come from the skills: [explaining](../skills/explaining-with-astrid/SKILL.md) → [directing](../skills/directing-astrid-videos/SKILL.md) → composition/sequence/Mink skills. This page is the technical recipe. Offline renders are review candidates, not native exports.

## 1. Project layout (in the marketing repository)

```
projects/<video>/<cut>/
  README.md                 entry point: what the latest version is and how to reproduce it
  V<n>-CONTINUATION.md      one per revision: what changed, what was verified, what is next
  PINS-v<n>.json            every pack commit the build uses (see 5)
  assets/ assets-v<n>/      input media with checksums and provenance (never generated replacements)
  audio/                    scratch narration (FLAC) and any spliced lines
  specs/                    authored scenes + production manifest (scene dependencies, frame windows, cut)
  output/beats.json         locked beat timings; output/word-timings.json word onsets
  render_<shot>_v<n>.py     project choreography for shots the pack scenes cannot express (see 3)
  reproduce_v<n>.py         fresh-build script; refuses an existing build directory
  render-receipt-v<n>.json  frames, hashes, pins and audits of the last verified build
```

Keep reusable look, motion and characters in Pom's Packs; keep timing, keys, copy and choreography in the project.

## 2. Narration and timing first

1. Write the five-beat script ([explaining](../skills/explaining-with-astrid/SKILL.md)).
2. Make replaceable scratch narration: one eSpeak line per beat (`espeak -v en-gb -s 195 -p 44 -a 85`), 0.04 s lead and 0.14 s tail, and lock `output/beats.json` (`id`, `at`, `duration`, `text`). Splice a changed line as its own FLAC; record the cut in the reproduce script.
3. Derive **word onsets** (`output/word-timings.json`) by synthesising word prefixes with the same voice, then confirming each against the mix's energy envelope. Land visual events on words ("cards arrive on *change*"), not on round numbers.

## 3. Rendering: standard scenes first, project choreography where needed

- **Standard scenes** use the common runner: `preview/render_project.py <manifest> --root <build>` renders every scene in dependency order, with [scene boundaries](scene-boundaries.md) carrying objects between scenes.
- **A continuous performer shot** (a camera over panels with Mink in world space) uses `render_camera_performance.render_camera(spec, output, assets, w, h, fps, hooks=...)`. Without hooks it is the stock renderer. Hooks let a project add choreography without forking it:

```python
import render_camera_performance as rcp
def underlay(world, k, t, px): ...          # project layers in world space, above panels, below the actor
def exclude(k, t, side): return ()          # layer ids to hide on the 'left'/'right' panel this frame
def actor(world, k, t, px, state, ctx):     # None = stock performer; else draw and return an audit dict
    return None if t < 7.25 else draw_my_mink(world, t, ctx)
rcp.render_camera(spec, out, assets, 768, 432, 24, hooks={'underlay': underlay, 'exclude': exclude, 'actor': actor})
```

  - `ctx` carries the resized sprites, cell, actor config and the frame's `foot_y`.
  - The last frame's world (after `underlay`, before the actor) is saved as `opening-clean-end.png`. The next shot may use it as its true starting plate.
  - To hold one panel, set `pan` beyond the last frame.

- **UI entries** (a performer into a panel opening) use `ui_character_entry` ([reference](ui-character-entry.md)):

```python
import ui_character_entry as ui
ap = ui.Aperture.from_panel(panel_box, {'x': .02, 'y': .045, 'width': .057, 'height': .19})
path = ui.ArrivalPath([(t0, *head0), (t1, edge - 22, ap.cy + 5), (t2, ap.cx, ap.cy)])   # monotone, arrives at rest
placed = ui.place(cell, marks.get('run', 6), path(t), ui.scale_ramp(1.8, 1.3, t0, t2, t))
placed = ui.contain(placed, panel_box)                       # once settled: nothing past the panel edge
cover, over = ui.badge((W, H), ap, icon, t - t_click)        # click into the proper avatar
frame, visible = ui.compose(bg, placed, ui.occluder(bg, panel_box, ap), ui.recess((W, H), ap), ap, cover=cover, over=over)
report = ui.audit_arrival(samples, path.target, (1, 0), contact_frame, hold_frame)
```

  Bake a resident performer into the panel's own clip, so it stays attached through later camera moves.

- **Stakes beats** (showing that something is a lot of work) use `overwhelm` and `workflow_graph`:

```python
from overwhelm import PileOn, TimelineFrenzy
from workflow_graph import load, render_card
cards = [render_card(load(p), (260, 168), p.name) for p in real_workflow_jsons]  # real ComfyUI UI-format graphs
pile = PileOn(cards, area=(60, 60, 708, 330), t0=8.9, t_last=12.4, count=28, seed=1,
              times=summon_beats + rain_times,              # explicit arrivals (e.g. on gesture beats)
              slots=[(203, 205, .5, -4), ...],              # orderly first cards, then random in `area`
              sweep_at=12.6)                                # gravity sweep
world.alpha_composite(pile.layer(world.size, t, origin=(-dx, -dy)))   # dx, dy = pile.shake(t, k)
frenzy = TimelineFrenzy((40, 96, 688, 186), tracks, thumbs, t0=12.55, freeze_at=15.75,
                        decelerate=(14.5, 17.0))            # slows to rest at the cut instead of freezing
```

- **Mink poses** come from the [pose catalog](../../review/mink-performer/CATALOG.md): reuse, then adapt (timing, facing, hop, shake, pictograms), then generate (see [creating Mink animations](../skills/creating-mink-animations/SKILL.md)).
- **Material** is explicit at every entry point. Set `ASTRID_VIDEO_MATERIAL_OPTIONS` (for example Independent Drift) for every render command, including project scripts and subrenders.
- **Rules.** Never rebuild a previous scene from screenshots, and never crop a composite into moving objects. The only allowed plate is the previous shot's true final frame, used as a static background.

## 4. Review and audits

- **Look before you claim.** Inspect frames around every change of action, depth or scene: contact sheets, then normal speed, then 3–4× slow motion of crops. A second visual reviewer, such as a vision model given the intended behaviour per sheet, is useful for catching glitches. Taste decisions stay with the director.
- **Assert the invariants in code.**
  - `audit_arrival`: no overshoot, no empty opening, no handoff jump.
  - Exposure: no actor pixel visible on screen while it should be hidden.
  - Untouched downstream scene files are byte-identical to the previous revision.
  - The run sprite and source mix hashes are unchanged.
  - Frame counts are exact.

## 5. Reproducibility

- Each build starts from a fresh, non-existent directory and a full-history pack checkout.
- `PINS-v<n>.json` lists every pack commit the build uses and what it supplies. For example: the base scene renderers, the performer and camera renderer, and the project primitives. The reproduce script checks each one with `git rev-parse <pin>^{commit}` and extracts only the named files with `git archive`. Do not use a moving branch.
- The receipt records the output hashes, frame counts, pins, audio hashes and audit reports. Byte equality across different encoder versions is not guaranteed, so record the FFmpeg version when it matters.
