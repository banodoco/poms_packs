"""Checks for the UI character entry primitives (aperture, occlusion, arrival)."""
from pathlib import Path
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ui_character_entry as ui

W, H = 320, 180
panel = {"x": 100, "y": 60, "width": 180, "height": 90}
slot = {"x": .05, "y": .1, "width": .2, "height": .4}

# Geometry is derived from the panel and moves with it.
ap = ui.Aperture.from_panel(panel, slot)
assert abs(ap.cx - (100 + .15 * 180)) < 1e-9 and abs(ap.cy - (60 + .3 * 90)) < 1e-9
moved = ui.Aperture.from_panel(dict(panel, x=140), slot)
assert abs(moved.cx - ap.cx - 40) < 1e-9 and moved.rx == ap.rx

# The occluder is opaque on the panel, transparent outside it and inside the hole.
frame = Image.new("RGBA", (W, H), "#F7F4ED")
occ = ui.occluder(frame, panel, ap, rim=None, lip=None)
alpha = np.array(occ.getchannel("A"))
assert alpha[10, 10] == 0 and alpha[140, 270] == 255
assert alpha[round(ap.cy), round(ap.cx)] == 0

# One actor behind the panel: visible only through the hole and outside the panel.
actor = Image.new("RGBA", (60, 20), (237, 107, 35, 255))
placed = (actor, (round(ap.cx) - 50, round(ap.cy) - 10))
out, visible = ui.compose(frame, placed, occ, ui.recess((W, H), ap), ap)
px = np.array(out.convert("RGB"))
assert visible > 0
assert tuple(px[round(ap.cy), round(ap.cx)]) == (237, 107, 35)            # through the hole
assert tuple(px[round(ap.cy), 95]) == (237, 107, 35)                      # outside the left edge (tail)
assert tuple(px[round(ap.cy), 101]) == (247, 244, 237)                    # hidden by the panel strip

# A contained resident shows nothing past the panel edge, only through the hole.
out, _ = ui.compose(frame, ui.contain(placed, panel), occ, ui.recess((W, H), ap), ap)
px = np.array(out.convert("RGB"))
assert tuple(px[round(ap.cy), 95]) == (247, 244, 237) and tuple(px[round(ap.cy), round(ap.cx)]) == (237, 107, 35)

# Landmark placement puts the landmark exactly on the target at any scale.
cell = Image.new("RGBA", (96, 88), (0, 0, 0, 0)); cell.putpixel((70, 40), (0, 0, 0, 255))
for scale in (1.0, 1.3, 1.81):
    im, (x, y) = ui.place(cell, (70, 40), (200, 100), scale)
    ys, xs = np.nonzero(np.array(im.getchannel("A")))
    assert abs(x + xs.mean() - 200) <= scale and abs(y + ys.mean() - 100) <= scale
im, (x, y) = ui.place(cell, (70, 40), (200, 100), 1.0, mirror=True)
ys, xs = np.nonzero(np.array(im.getchannel("A")))
assert abs(x + xs.mean() - 200) <= 1 and abs(y + ys.mean() - 100) <= 1

# Arrival paths reach the target with zero velocity, never pass it, then hold.
path = ui.ArrivalPath([(0, 0, 300), (1, 150, 110), (1.5, 200, 100)], start_velocity=(400, None))
xs = [path(t / 240)[0] for t in range(0, 481)]
ys = [path(t / 240)[1] for t in range(0, 481)]
assert max(xs) <= 200 + 1e-9 and min(ys) >= 100 - 1e-9
assert all(b >= a - 1e-9 for a, b in zip(xs, xs[1:])) and all(b <= a + 1e-9 for a, b in zip(ys, ys[1:]))
assert path(1.5) == (200, 100) and path(9) == (200, 100)
assert abs(path(1.5)[0] - path(1.5 - 1e-3)[0]) < .05                     # arrives, does not snap
assert abs(ui.scale_ramp(1.8, 1.3, 0, 1, 1) - 1.3) < 1e-12 and ui.scale_ramp(1.8, 1.3, 0, 1, 5) == 1.3

# The audit flags overshoot, empty frames and a jump at the handoff.
good = [{"frame": k, "head": path(k / 24), "visible": 5 if k >= 30 else 0} for k in range(48)]
report = ui.audit_arrival(good, path.target, (1, 0), contact_frame=36, hold_frame=40)
assert report["ok"] and report["handoffJumpPx"] < .5, report
bad = [dict(s) for s in good]; bad[38]["head"] = (205, 100); bad[44]["visible"] = 0
report = ui.audit_arrival(bad, path.target, (1, 0), contact_frame=36, hold_frame=40)
assert not report["ok"] and report["overshootPx"] > 4 and report["emptyApertureFrames"] == [44]
print("PASS: aperture from panel geometry, real occluder hole, single occluded actor, landmark placement, monotone arrival without overshoot, hold and continuity audit.")
