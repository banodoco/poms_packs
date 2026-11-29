"""Reusable offline primitives for a sprite performer entering a UI surface.

A performer approaches a panel, passes *behind* it and resolves into an opening
(an avatar recess) that belongs to the panel itself. This module owns the
generic parts only: aperture geometry derived from resolved panel geometry,
occluder/recess layers, landmark-anchored sprite placement, monotone arrival
paths that cannot overshoot, a single-actor compositor and a continuity audit.
Project timing, positions and choreography stay in the project.

Layer order (back to front)::

    background frame  ->  recess (back wall of the opening)  ->  actor  ->  occluder (panel with a real hole)

The actor is drawn once per frame. Whatever of it lies inside the hole is
visible; whatever lies outside the panel (for example a tail past the panel
edge) is visible; everything else is hidden by the panel. There is no separate
"head" or "tail" crop and no cross-fade, so the moving actor and the settled
avatar are the same pixels in the same place.
"""
from __future__ import annotations

from dataclasses import dataclass
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


# ---------------------------------------------------------------- geometry

@dataclass(frozen=True)
class Aperture:
    """Elliptical opening in pixel coordinates of the surface it is cut into."""

    cx: float
    cy: float
    rx: float
    ry: float

    @classmethod
    def from_panel(cls, panel: dict, slot: dict, inset: float = 1.5) -> "Aperture":
        """Derive the opening from a resolved panel box (pixels) and a slot rect
        normalised to that panel. ``inset`` keeps the interior inside the rim."""
        x = panel["x"] + slot["x"] * panel["width"]
        y = panel["y"] + slot["y"] * panel["height"]
        w = slot["width"] * panel["width"]
        h = slot["height"] * panel["height"]
        return cls(x + w / 2, y + h / 2, w / 2 - inset, h / 2 - inset)

    def offset(self, dx: float, dy: float = 0) -> "Aperture":
        return Aperture(self.cx + dx, self.cy + dy, self.rx, self.ry)

    @property
    def center(self) -> tuple[float, float]:
        return (self.cx, self.cy)

    def bbox(self, pad: float = 0) -> tuple[int, int, int, int]:
        return (math.floor(self.cx - self.rx - pad), math.floor(self.cy - self.ry - pad),
                math.ceil(self.cx + self.rx + pad), math.ceil(self.cy + self.ry + pad))

    def mask(self, size: tuple[int, int]) -> np.ndarray:
        """Boolean interior mask for an image of ``size`` (width, height)."""
        w, h = size
        yy, xx = np.mgrid[0:h, 0:w]
        return ((xx + .5 - self.cx) ** 2 / self.rx ** 2 + (yy + .5 - self.cy) ** 2 / self.ry ** 2) <= 1.0


def occluder(frame: Image.Image, panel: dict, aperture: Aperture, rim: str | None = "#A79D90",
             rim_width: int = 2, lip: str | None = "#E4DED4") -> Image.Image:
    """The panel as a foreground layer: transparent outside ``panel`` and inside
    the aperture, with the opening's rim drawn as part of the panel."""
    rgba = np.array(frame.convert("RGBA"))
    alpha = np.zeros(rgba.shape[:2], np.uint8)
    x, y, w, h = (round(panel[k]) for k in ("x", "y", "width", "height"))
    alpha[y:y + h, x:x + w] = 255
    alpha[aperture.mask(frame.size)] = 0
    rgba[..., 3] = alpha
    layer = Image.fromarray(rgba, "RGBA")
    if rim or lip:
        ring = Image.new("RGBA", frame.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(ring)
        x0, y0 = aperture.cx - aperture.rx - rim_width, aperture.cy - aperture.ry - rim_width
        x1, y1 = aperture.cx + aperture.rx + rim_width - 1, aperture.cy + aperture.ry + rim_width - 1
        if rim:
            d.ellipse((x0, y0, x1, y1), outline=rim, width=rim_width)
        if lip:
            d.ellipse((x0 + rim_width, y0 + rim_width, x1 - rim_width, y1 - rim_width), outline=lip, width=1)
        layer = Image.alpha_composite(layer, ring)
    return layer


def recess(size: tuple[int, int], aperture: Aperture, fill: str = "#EDE7DC") -> Image.Image:
    """Back wall of the opening: visible through the hole, behind the actor."""
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    rgba = np.array(layer)
    color = Image.new("RGBA", (1, 1), fill).getpixel((0, 0))
    rgba[aperture.mask(size)] = color
    return Image.fromarray(rgba, "RGBA")


# ---------------------------------------------------------------- landmarks

class Landmarks:
    """Per-sprite-frame landmark (e.g. head centre) in source-cell pixels.

    JSON shape: ``{"cell": {"width": 96, "height": 88}, "landmarks": {"head":
    {"run": {"6": [77, 47]}, "settle": {"1": [53, 42]}}}}``. A ``"*"`` index
    applies to every frame of that sprite.
    """

    def __init__(self, data: dict):
        self.cell = data["cell"]
        self.data = data["landmarks"]

    @classmethod
    def load(cls, path: Path) -> "Landmarks":
        return cls(json.loads(Path(path).read_text()))

    def get(self, sprite: str, index: int, name: str = "head") -> tuple[float, float]:
        table = self.data[name][sprite]
        point = table.get(str(index), table.get("*"))
        if point is None:
            raise KeyError(f"No {name} landmark for {sprite}[{index}]")
        return (float(point[0]), float(point[1]))


def place(cell: Image.Image, landmark: tuple[float, float], target: tuple[float, float], scale: float,
          mirror: bool = False) -> tuple[Image.Image, tuple[int, int]]:
    """Scale a sprite cell (nearest neighbour, ``scale`` display px per source px)
    so that ``landmark`` lands on ``target``. Returns the image and its top-left."""
    if mirror:
        cell = cell.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        landmark = (cell.width - landmark[0], landmark[1])
    w, h = max(1, round(cell.width * scale)), max(1, round(cell.height * scale))
    im = cell.resize((w, h), Image.Resampling.NEAREST)
    sx, sy = w / cell.width, h / cell.height
    return im, (round(target[0] - landmark[0] * sx), round(target[1] - landmark[1] * sy))


def contain(placed: tuple[Image.Image, tuple[int, int]], box: dict) -> tuple[Image.Image, tuple[int, int]]:
    """Keep a resident performer wholly inside a panel: clear every actor pixel outside
    ``box`` (pixels). Once settled behind a panel, the actor is then only ever seen
    through the panel's own opening (no stray tail or paw past the edge)."""
    im, (x, y) = placed
    a = np.array(im)
    bx, by, bw, bh = (round(box[k]) for k in ('x', 'y', 'width', 'height'))
    yy, xx = np.mgrid[0:im.height, 0:im.width]
    outside = (xx + x < bx) | (xx + x >= bx + bw) | (yy + y < by) | (yy + y >= by + bh)
    a[outside, 3] = 0
    return Image.fromarray(a, 'RGBA'), (x, y)


def landmark_world(anchor_world: tuple[float, float], anchor_src: tuple[float, float],
                   landmark_src: tuple[float, float], scale: float) -> tuple[float, float]:
    """Where a landmark sits when the cell is placed by another anchor (e.g. a foot
    anchor on the ground). Use to start a landmark-driven path without a jump."""
    return (anchor_world[0] + (landmark_src[0] - anchor_src[0]) * scale,
            anchor_world[1] + (landmark_src[1] - anchor_src[1]) * scale)


# ---------------------------------------------------------------- motion

def _pchip_slopes(t: list[float], v: list[float], start: float | None, end: float | None) -> list[float]:
    n = len(t)
    h = [t[i + 1] - t[i] for i in range(n - 1)]
    d = [(v[i + 1] - v[i]) / h[i] for i in range(n - 1)]
    m = [0.0] * n
    for i in range(1, n - 1):
        if d[i - 1] * d[i] <= 0:
            m[i] = 0.0
        else:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    m[0] = d[0] if start is None else start
    m[-1] = d[-1] if end is None else end
    # Fritsch-Carlson limiter keeps every segment monotone: no overshoot.
    for i in range(n - 1):
        if d[i] == 0:
            m[i] = m[i + 1] = 0.0
            continue
        a, b = m[i] / d[i], m[i + 1] / d[i]
        if a < 0:
            m[i] = 0.0
            a = 0.0
        if b < 0:
            m[i + 1] = 0.0
            b = 0.0
        s = a * a + b * b
        if s > 9:
            tau = 3 / math.sqrt(s)
            m[i], m[i + 1] = tau * a * d[i], tau * b * d[i]
    return m


class ArrivalPath:
    """Monotone cubic path through timed keys ``(t, x, y)`` that *arrives*:
    zero velocity at the final key, then holds exactly. Each coordinate is
    monotone between keys whose values are monotone, so a path whose keys
    approach the target never passes it."""

    def __init__(self, keys: list[tuple[float, float, float]], start_velocity: tuple[float, float] | None = None):
        if len(keys) < 2 or any(keys[i + 1][0] <= keys[i][0] for i in range(len(keys) - 1)):
            raise ValueError("ArrivalPath needs at least two strictly increasing keys")
        self.t = [k[0] for k in keys]
        self.x = [k[1] for k in keys]
        self.y = [k[2] for k in keys]
        sv = start_velocity or (None, None)
        self.mx = _pchip_slopes(self.t, self.x, sv[0], 0.0)
        self.my = _pchip_slopes(self.t, self.y, sv[1], 0.0)

    @property
    def target(self) -> tuple[float, float]:
        return (self.x[-1], self.y[-1])

    @property
    def arrival(self) -> float:
        return self.t[-1]

    def _eval(self, v, m, t):
        if t <= self.t[0]:
            return v[0]
        if t >= self.t[-1]:
            return v[-1]
        i = max(j for j in range(len(self.t) - 1) if self.t[j] <= t)
        h = self.t[i + 1] - self.t[i]
        s = (t - self.t[i]) / h
        h00, h10 = 2 * s ** 3 - 3 * s ** 2 + 1, s ** 3 - 2 * s ** 2 + s
        h01, h11 = -2 * s ** 3 + 3 * s ** 2, s ** 3 - s ** 2
        return h00 * v[i] + h10 * h * m[i] + h01 * v[i + 1] + h11 * h * m[i + 1]

    def __call__(self, t: float) -> tuple[float, float]:
        return (self._eval(self.x, self.mx, t), self._eval(self.y, self.my, t))


def smoothstep(u: float) -> float:
    u = min(1.0, max(0.0, u))
    return u * u * (3 - 2 * u)


def scale_ramp(s0: float, s1: float, t0: float, t1: float, t: float) -> float:
    """Perspective/representation scale change interpolated over the approach;
    exactly ``s1`` from ``t1`` onward (no second snap at landing)."""
    return s0 + (s1 - s0) * smoothstep((t - t0) / (t1 - t0) if t1 > t0 else 1.0)


# ---------------------------------------------------------------- compositing

def compose(background: Image.Image, actor: tuple[Image.Image, tuple[int, int]] | None,
            occluder_layer: Image.Image | None, recess_layer: Image.Image | None = None,
            aperture: Aperture | None = None, cover: Image.Image | None = None,
            over: Image.Image | None = None) -> tuple[Image.Image, int]:
    """Composite one frame. Returns the image and the number of actor pixels
    visible inside the aperture (for the continuity audit).

    ``cover`` sits between the actor and the occluder (e.g. the avatar badge
    that replaces the head inside the opening while the tail stays outside);
    ``over`` sits above everything (rim flash, sparks)."""
    out = background.convert("RGBA").copy()
    if recess_layer is not None:
        out.alpha_composite(recess_layer)
    visible = 0
    if actor is not None:
        im, (x, y) = actor
        layer = Image.new("RGBA", out.size, (0, 0, 0, 0))
        layer.paste(im, (x, y), im)
        out.alpha_composite(layer)
        if aperture is not None:
            a = np.array(layer.getchannel("A")) > 0
            if occluder_layer is not None:
                a &= np.array(occluder_layer.getchannel("A")) == 0
            visible = int((a & aperture.mask(out.size)).sum())
    if cover is not None:
        out.alpha_composite(cover)
        if aperture is not None:
            visible = max(visible, int(((np.array(cover.getchannel("A")) > 0) & aperture.mask(out.size)).sum()))
    if occluder_layer is not None:
        out.alpha_composite(occluder_layer)
    if over is not None:
        out.alpha_composite(over)
    return out, visible


def badge(size: tuple[int, int], aperture: Aperture, icon: Image.Image, since: float, scale: float = 1.0,
          fill: str | None = None, pop: float = .125, flash: float = .1, sparks: int = 6,
          accent: tuple = (237, 107, 35, 255), spark_px: int = 2, reach: float = 9.0,
          spark_time: float = .28) -> tuple[Image.Image, Image.Image]:
    """The resident performer "clicks" into its proper avatar.

    Returns (cover, over) for ``compose``. ``cover``: the icon (nearest
    neighbour, ``scale`` x, briefly popped larger) clipped to the opening, over
    an optional fill. ``over``: a short rim flash and a few square pixel sparks
    leaving the rim. ``since`` is seconds after the click (negative: nothing).
    """
    cover = Image.new("RGBA", size, (0, 0, 0, 0))
    over = Image.new("RGBA", size, (0, 0, 0, 0))
    if since < 0:
        return cover, over
    k = scale * (1 + .25 * (1 - smoothstep(since / pop)))
    im = icon.resize((max(1, round(icon.width * k)), max(1, round(icon.height * k))), Image.Resampling.NEAREST)
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    if fill:
        layer = recess(size, aperture, fill)
    layer.alpha_composite(im, (round(aperture.cx - im.width / 2), round(aperture.cy - im.height / 2)))
    rgba = np.array(layer)
    rgba[~aperture.mask(size), 3] = 0
    cover = Image.fromarray(rgba, "RGBA")
    d = ImageDraw.Draw(over)
    if since < flash:
        d.ellipse((aperture.cx - aperture.rx - 2, aperture.cy - aperture.ry - 2,
                   aperture.cx + aperture.rx + 1, aperture.cy + aperture.ry + 1), outline=accent, width=2)
    if since < spark_time:
        u = since / spark_time
        alpha = round(255 * (1 - u))
        for i in range(sparks):
            ang = 2 * math.pi * (i + .5) / sparks - math.pi / 2
            r = 1 + reach * (1 - (1 - u) ** 2)
            x = aperture.cx + math.cos(ang) * (aperture.rx + r)
            y = aperture.cy + math.sin(ang) * (aperture.ry + r)
            d.rectangle((round(x - spark_px / 2), round(y - spark_px / 2), round(x - spark_px / 2) + spark_px - 1,
                         round(y - spark_px / 2) + spark_px - 1), fill=accent[:3] + (alpha,))
    return cover, over


# ---------------------------------------------------------------- audit

def audit_arrival(samples: list[dict], target: tuple[float, float], approach: tuple[float, float],
                  contact_frame: int, hold_frame: int, tol: float = 0.51) -> dict:
    """Check an entry against the UI-character-transition rules.

    ``samples``: one dict per frame with ``frame``, ``head`` (x, y), ``visible``
    (actor pixels inside the aperture) and ``sprite`` (name, index).
    ``approach``: unit-ish direction of travel into the opening (e.g. (1, 0)
    for entry from the left). Overshoot means the head passes the target along
    that direction.
    """
    ax, ay = approach
    norm = math.hypot(ax, ay) or 1.0
    ax, ay = ax / norm, ay / norm
    along = [((s["head"][0] - target[0]) * ax + (s["head"][1] - target[1]) * ay) for s in samples]
    overshoot = max(along) if along else 0.0
    after = [s for s in samples if s["frame"] >= contact_frame]
    empty = [s["frame"] for s in after if s["visible"] <= 0]
    held = [s for s in samples if s["frame"] >= hold_frame]
    drift = max((math.hypot(s["head"][0] - target[0], s["head"][1] - target[1]) for s in held), default=0.0)
    moving = [s for s in samples if s["frame"] < hold_frame]
    snap = math.hypot(moving[-1]["head"][0] - held[0]["head"][0], moving[-1]["head"][1] - held[0]["head"][1]) if moving and held else 0.0
    steps = [math.hypot(b["head"][0] - a["head"][0], b["head"][1] - a["head"][1]) for a, b in zip(samples, samples[1:])]
    report = {
        "overshootPx": round(overshoot, 3),
        "emptyApertureFrames": empty,
        "heldDriftPx": round(drift, 3),
        "handoffJumpPx": round(snap, 3),
        "maxStepPx": round(max(steps, default=0.0), 3),
        "ok": overshoot <= tol and not empty and drift <= tol,
    }
    return report
