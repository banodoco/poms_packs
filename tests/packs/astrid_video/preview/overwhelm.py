"""Deterministic "too much work" visuals for the Stakes beat of an explainer.

``PileOn``: real cards (e.g. workflow graphs) land on top of each other at an
accelerating rate, then can be swept away under gravity.
``TimelineFrenzy``: an editing timeline whose clips enter, jump tracks, trim and
leave faster and faster, with a restless playhead, then freeze in place.

Both are seeded and pure functions of time, so any frame can be rendered
independently. They return RGBA layers; the caller owns placement, timing and
what sits in front (usually the performer).
"""
from __future__ import annotations

import math
import random

from PIL import Image, ImageDraw, ImageFont

MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'


def _ease_out(u):
    u = min(1.0, max(0.0, u))
    return 1 - (1 - u) ** 3


def _smooth(u):
    u = min(1.0, max(0.0, u))
    return u * u * (3 - 2 * u)


class PileOn:
    """Cards land one after another inside ``area`` between ``t0`` and ``t_last``.

    Arrival times follow t0 + (t_last - t0) * (1 - (1 - i/(n-1)) ** accel), so the
    gaps shrink as the pile grows. ``sweep_at`` (optional) drops everything away
    under gravity with a small stagger.
    """

    def __init__(self, cards, area, t0, t_last, count, seed=7, accel=2.4, drop=.18,
                 max_angle=8.0, scale_range=(.82, 1.08), first_area=None, sweep_at=None, gravity=2600.0,
                 times=None, slots=None):
        """``times``: explicit arrival times (overrides the accelerating formula, e.g. summoned
        cards on gesture beats). ``slots``: (cx, cy, scale, angle) for the first cards, so an
        orderly arrangement can precede the chaos; later cards are random inside ``area``."""
        rnd = random.Random(seed)
        self.items = []
        x0, y0, x1, y1 = area
        for i in range(count):
            u = i / max(1, count - 1)
            at = times[i] if times is not None else t0 + (t_last - t0) * (1 - (1 - u) ** accel)
            box = first_area if (first_area and i < max(2, count // 6)) else area
            bx0, by0, bx1, by1 = box
            card = cards[i % len(cards)]
            s = rnd.uniform(*scale_range)
            angle = rnd.uniform(-max_angle, max_angle)
            cx, cy = rnd.uniform(bx0, bx1), rnd.uniform(by0, by1)
            if slots is not None and i < len(slots):
                cx, cy, s, angle = slots[i]
            self.items.append(dict(
                card=card, at=at, scale=s, angle=angle,
                cx=cx, cy=cy,
                sweep=(sweep_at + rnd.uniform(0, .16)) if sweep_at is not None else None,
                vx=rnd.uniform(-160, 160), spin=rnd.uniform(-40, 40)))
        self.drop = drop
        self.gravity = gravity
        self._cache = {}

    def _render(self, item, scale, angle):
        key = (id(item['card']), round(scale, 3), round(angle, 1))
        if key not in self._cache:
            c = item['card']
            im = c.resize((max(1, round(c.width * scale)), max(1, round(c.height * scale))), Image.Resampling.LANCZOS)
            self._cache[key] = im.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
            if len(self._cache) > 400:
                self._cache.pop(next(iter(self._cache)))
        return self._cache[key]

    def landed(self, t):
        return sum(1 for it in self.items if it['at'] + self.drop <= t and (it['sweep'] is None or t < it['sweep']))

    def shake(self, t, k, amplitude=2.5):
        """Small alternating offset that grows with the pile (per frame index k)."""
        n = self.landed(t) / max(1, len(self.items))
        a = round(amplitude * n * n)
        return ((1 if k % 2 else -1) * a, (1 if (k // 2) % 2 else -1) * (a // 2))

    def layer(self, size, t, origin=(0, 0)):
        out = Image.new('RGBA', size, (0, 0, 0, 0))
        for it in self.items:
            if t < it['at']:
                continue
            u = (t - it['at']) / self.drop
            e = _ease_out(u)
            scale = it['scale'] * (1.16 - .16 * e)
            angle = it['angle'] + 5 * (1 - e)
            dx, dy = 0.0, -34 * (1 - e)
            alpha = min(1.0, u * 2.5)
            if it['sweep'] is not None and t >= it['sweep']:
                tau = t - it['sweep']
                dx, dy = it['vx'] * tau, .5 * self.gravity * tau * tau
                angle += it['spin'] * tau
                if it['cy'] + dy - 200 > size[1]:
                    continue
            im = self._render(it, scale, angle)
            if alpha < 1:
                im = im.copy()
                im.putalpha(im.getchannel('A').point(lambda v: round(v * alpha)))
            out.alpha_composite(im, (round(it['cx'] + dx - origin[0] - im.width / 2), round(it['cy'] + dy - origin[1] - im.height / 2)))
        return out


class TimelineFrenzy:
    """A timeline panel whose clips move restlessly between ``t0`` and ``freeze_at``.

    ``tracks``: list of (label, kind) with kind 'video' or 'audio'.
    ``thumbs``: images used as video clip filmstrips.
    """

    PANEL = (255, 254, 250, 255)
    EDGE = (213, 208, 197, 255)
    LANE = [(247, 244, 237, 255), (241, 237, 228, 255)]
    INK = (37, 36, 31, 255)
    MUTED = (97, 94, 85, 255)
    ACCENT = (237, 107, 35, 255)
    AUDIO = [(126, 184, 168, 255), (176, 196, 132, 255), (150, 170, 214, 255)]

    def __init__(self, rect, tracks, thumbs, t0, freeze_at, seed=11, clips=24, start_interval=.62,
                 end_interval=.11, move=.11, enter=.35, timecode='00:00:{:02d}:{:02d}', decelerate=None):
        """``decelerate=(d0, d1)``: instead of stopping dead at ``freeze_at``, the frenzy's clock
        slows smoothly from full speed at d0 to rest at d1 (velocity eases to zero), reaching
        d0 + (d1 - d0) / 2 of frenzy time. Set ``freeze_at`` to that value so the clips'
        schedule ends exactly where the clock comes to rest."""
        self.decelerate = decelerate
        self.x, self.y, self.w, self.h = rect
        self.tracks = tracks
        self.thumbs = thumbs
        self.t0, self.freeze_at = t0, freeze_at
        self.move = move
        self.enter = enter
        self.label_w = 34
        self.ruler_h = 18
        self.lane_h = (self.h - self.ruler_h - 4) / len(tracks)
        self.timecode = timecode
        self.font = ImageFont.truetype(MONO, 8)
        self.font_small = ImageFont.truetype(MONO, 7)
        rnd = random.Random(seed)
        span = self.w - self.label_w - 8
        self.clips = []
        for i in range(clips):
            kind_tracks = [j for j, tr in enumerate(tracks)]
            states = []
            t = t0 + rnd.uniform(0, enter * 2.2)
            while t < freeze_at:
                frac = (t - t0) / max(1e-6, freeze_at - t0)
                interval = start_interval * (1 - frac) + end_interval * frac
                track = rnd.choice(kind_tracks)
                length = rnd.uniform(.07, .26) * span
                start = rnd.uniform(-.08 * span, span - length * .6)
                states.append((t, track, start, length))
                t += interval * rnd.uniform(.6, 1.4)
            self.clips.append(dict(states=states, thumb=i % max(1, len(thumbs)), name=f'shot_{i + 1:02d}_v{rnd.randint(1, 9)}',
                                   hue=i % len(self.AUDIO), side=rnd.choice((-1, 1))))
        self._strip = {}

    def clock(self, t):
        """Frenzy time for scene time t (identity unless decelerating)."""
        if not self.decelerate:
            return t
        d0, d1 = self.decelerate
        if t <= d0:
            return t
        u = min(1.0, (t - d0) / (d1 - d0))
        return d0 + (d1 - d0) * (u - u * u / 2)

    def _state(self, clip, t):
        st = clip['states']
        if not st or t < st[0][0]:
            return None
        t = min(t, self.freeze_at)
        i = max(j for j in range(len(st)) if st[j][0] <= t)
        cur = st[i]
        if i == 0:
            u = _ease_out((t - cur[0]) / self.enter)
            off = clip['side'] * (self.w + 40)
            return cur[1], cur[2] + off * (1 - u), cur[3], u
        prev = st[i - 1]
        u = _ease_out((t - cur[0]) / self.move)
        return (cur[1] if u > .5 else prev[1]), prev[2] + (cur[2] - prev[2]) * u, prev[3] + (cur[3] - prev[3]) * u, 1.0, prev[1], cur[1], u

    def _filmstrip(self, thumb, width, height):
        key = (thumb, width, height)
        if key not in self._strip:
            src = self.thumbs[thumb].convert('RGB')
            tw = max(8, round(height * 16 / 9))
            tile = src.resize((tw, height), Image.Resampling.LANCZOS)
            strip = Image.new('RGB', (max(1, width), height))
            for x in range(0, width, tw):
                strip.paste(tile, (x, 0))
            self._strip[key] = strip
            if len(self._strip) > 600:
                self._strip.pop(next(iter(self._strip)))
        return self._strip[key]

    def lane_y(self, track):
        return self.y + self.ruler_h + 2 + track * self.lane_h

    def playhead(self, t):
        t = min(t, self.freeze_at)
        tt = t - self.t0
        span = self.w - self.label_w - 8
        u = .5 + .32 * math.sin(tt * 3.1) + .14 * math.sin(tt * 9.7 + 1) + .05 * math.sin(tt * 23.0)
        return self.x + self.label_w + 4 + span * min(.98, max(.02, u))

    def layer(self, size, t, alpha=1.0, origin=(0, 0)):
        t = self.clock(t)
        out = Image.new('RGBA', size, (0, 0, 0, 0))
        panel = Image.new('RGBA', (self.w, self.h), (0, 0, 0, 0))
        d = ImageDraw.Draw(panel)
        d.rounded_rectangle((0, 0, self.w - 1, self.h - 1), 5, fill=self.PANEL, outline=self.EDGE)
        # Ruler
        span = self.w - self.label_w - 8
        d.line((self.label_w, self.ruler_h, self.w - 4, self.ruler_h), fill=self.EDGE)
        for i in range(0, 25):
            x = self.label_w + 4 + span * i / 24
            d.line((x, self.ruler_h - (6 if i % 4 == 0 else 3), x, self.ruler_h), fill=self.MUTED)
            if i % 4 == 0:
                d.text((x + 2, 3), self.timecode.format(i // 4 * 2, 0), font=self.font_small, fill=self.MUTED)
        for j, (label, kind) in enumerate(self.tracks):
            ly = self.lane_y(j) - self.y
            d.rectangle((self.label_w, ly, self.w - 4, ly + self.lane_h - 1), fill=self.LANE[j % 2])
            d.text((6, ly + self.lane_h / 2), label, font=self.font, fill=self.MUTED, anchor='lm')
        out.alpha_composite(panel, (self.x - origin[0], self.y - origin[1]))
        clip_layer = Image.new('RGBA', size, (0, 0, 0, 0))
        cd = ImageDraw.Draw(clip_layer)
        left = self.x + self.label_w + 4 - origin[0]
        right = self.x + self.w - 4 - origin[0]
        for clip in self.clips:
            s = self._state(clip, t)
            if s is None:
                continue
            track, start, length = s[0], s[1], s[2]
            if len(s) > 4:
                ya, yb, u = self.lane_y(s[4]), self.lane_y(s[5]), s[6]
                yy = ya + (yb - ya) * u
            else:
                yy = self.lane_y(track)
            x0 = left + start
            x1 = x0 + length
            if x1 < left - 30 or x0 > right + 30:
                continue
            top = round(yy - origin[1] + 2)
            hh = max(4, round(self.lane_h - 4))
            kind = self.tracks[track][1]
            w = max(2, round(x1 - x0))
            if kind == 'video':
                clip_layer.paste(self._filmstrip(clip['thumb'], w, hh), (round(x0), top))
                cd.rectangle((round(x0), top, round(x0) + w - 1, top + hh - 1), outline=self.INK, width=1)
                cd.rectangle((round(x0) + 1, top + 1, round(x0) + min(w - 2, 6 + 5 * len(clip['name'])), top + 9), fill=(37, 36, 31, 200))
                cd.text((round(x0) + 3, top + 1), clip['name'], font=self.font_small, fill=(247, 244, 237, 255))
            else:
                col = self.AUDIO[clip['hue']]
                cd.rounded_rectangle((round(x0), top, round(x0) + w - 1, top + hh - 1), 2, fill=col, outline=(60, 80, 70, 255))
                mid = top + hh / 2
                for xx in range(round(x0) + 2, round(x0) + w - 2, 2):
                    a = abs(math.sin(xx * .37 + clip['hue']) * math.sin(xx * .09)) * (hh / 2 - 2)
                    cd.line((xx, mid - a, xx, mid + a), fill=(40, 60, 52, 255))
        # Keep clips inside the lane area (the panel clips them).
        mask = Image.new('L', size, 0)
        ImageDraw.Draw(mask).rectangle((left, self.y + self.ruler_h + 1 - origin[1], right, self.y + self.h - 3 - origin[1]), fill=255)
        clipped = Image.new('RGBA', size, (0, 0, 0, 0))
        clipped.paste(clip_layer, (0, 0), Image.composite(clip_layer.getchannel('A'), Image.new('L', size, 0), mask))
        out.alpha_composite(clipped)
        ph = self.playhead(t) - origin[0]
        pd = ImageDraw.Draw(out)
        pd.line((ph, self.y - origin[1] + 2, ph, self.y + self.h - 3 - origin[1]), fill=self.ACCENT, width=2)
        pd.polygon([(ph - 5, self.y - origin[1] + 2), (ph + 5, self.y - origin[1] + 2), (ph, self.y - origin[1] + 9)], fill=self.ACCENT)
        if alpha < 1:
            out.putalpha(out.getchannel('A').point(lambda v: round(v * alpha)))
        return out
