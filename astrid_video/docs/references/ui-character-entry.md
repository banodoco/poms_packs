# UI character entry (offline primitives)

Technical contract for a performer entering a UI surface through an opening that belongs to the panel. Creative rules live in [UI character transitions](../skills/ui-character-transitions/SKILL.md); this page owns the implementation in `tests/packs/astrid_video/preview/ui_character_entry.py` (test: `test_ui_character_entry.py`). Offline preview only; not an admitted native effect.

## Layers

Back to front: background frame → `recess` (back wall of the opening) → one actor → `occluder` (the panel's own pixels, transparent outside the panel box and inside the hole, with its rim). The actor is drawn once per frame. It is visible through the hole and wherever it lies outside the panel (for example a tail past the edge) and hidden elsewhere. Do not add separate head or tail crops, cross-fades or "behind" toggles. Draw the panel shell, including the empty opening, before contact. If the panel's content reveals later, reveal only that content.

## Geometry and placement

- `Aperture.from_panel(panel_box_px, slot_rect_normalised)` derives the opening from resolved panel geometry. Offset it with the panel/camera; never position a free-floating ring.
- `Landmarks` reads per-sprite-frame landmarks in source-cell pixels. Calibrated v31 performer face centres are in `astrid_video/review/mink-performer/v31/head-landmarks.json`. Add an entry, measured from actual pixels, before steering a new sprite frame.
- `place(cell, landmark, target, scale)` places a cell so the landmark lands on the target. `scale` is display px per source px, nearest-neighbour.
- `landmark_world(...)` converts a foot-anchored ground placement into the landmark position, so a path can start at take-off without a jump.

## Motion

- `ArrivalPath([(t, x, y), …])` is a Fritsch–Carlson monotone cubic with zero velocity at the last key. It holds exactly afterwards. With monotone keys, neither coordinate passes the target. Typical keys: take-off head, a point level with the opening just outside the panel edge, and the opening centre.
- `scale_ramp(s0, s1, t0, t1, t)` interpolates a deliberate size change over the leap and is exactly `s1` after arrival.
- On arrival, swap only through approved settle frames pinned at the same landmark. Then hold the resident pose in the panel's own media, so it stays attached through later camera moves.

## Containing the resident

`contain(placed, box)` clears every actor pixel outside the panel box. Apply it from the settled frame onward, including in any baked panel clip, so a settled performer shows only through the opening.

## Avatar click

`badge(size, aperture, icon, since, scale)` resolves the resident performer into its proper avatar. It returns a `cover` layer (the icon clipped to the opening, with a short pop) and an `over` layer (rim flash and square pixel sparks), both passed to `compose`. The actor stays drawn behind the panel, contained by `contain`, so nothing shows past the edge after the click. Use nearest-neighbour icon scales of 1x or 0.5x (for example the 32 px app favicon in a 30 px chat socket, or 16 px in a terminal header). Pair it with a soft click in the mix.

## Audit

`compose(...)` returns the frame and the count of actor pixels visible inside the opening. `audit_arrival(samples, target, approach, contact_frame, hold_frame)` reports:

- `overshootPx` along the approach direction;
- `emptyApertureFrames` after contact;
- `heldDriftPx`;
- `handoffJumpPx` between the last moving frame and the first held frame;
- `maxStepPx`.

Run it horizontally and vertically, save it with the render, and still inspect every frame around contact at normal and slow speed.
