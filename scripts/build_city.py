#!/usr/bin/env python3
"""A miniature art-deco city built from a year of contributions, with a tiny
pixel me swinging across it, filmed from several camera angles.

Every lot is one day and every district one month (12 districts, 4 x 3).
A building's height is that day's contribution count; quiet days are parks.
Styles step up with the count: house, factory with a smoking stack, deco
tower, skyscraper with a gold spire. The city is projected in 3D from three
camera yaws; the film cuts between them, with a follow cam that tracks the
swing and a final pull-back. Pure SVG + SMIL, so it plays inside a README.

  python scripts/build_city.py              # live (needs GH_TOKEN) -> metrics/city.svg
"""
import datetime as dt
import math
import os
from xml.sax.saxutils import escape

import theme
import tiny_me

W, H = 840, 520
S = 14.0                       # px per world unit at camera scale 1
FPS = 12
YAWS = [math.radians(a) for a in (0, 58, -38)]

GROUND, PLATE, ROAD_LINE = "#152a2f", "#1f4a45", "#c9a56a"
HOUSE, ROOF = "#c0634f", "#f0c39a"
BRICK, STACK = "#9c4a3c", "#6e2f2a"
TEAL, BLUE, GOLD = "#3fa18f", "#3f74b0", "#e8c27a"
PAD = "#2a5a53"
VOID = "#1d3a3e"

DIST_W, DIST_D, GAP = 7, 6, 1.3            # lots per district, road width
BODY = .85                                 # my height in world units
SPRITE_SCALE = BODY * S / tiny_me.SPRITE_H


# ------------------------------------------------------------------ helpers
def shade(hex_color, f):
    r, g, b = (int(hex_color[i:i + 2], 16) for i in (1, 3, 5))
    return "#%02x%02x%02x" % tuple(max(0, min(255, round(c * f))) for c in (r, g, b))


def height(c):
    return .3 + c * .075


class View:
    def __init__(self, yaw, cx, cy):
        self.c, self.s, self.cx, self.cy = math.cos(yaw), math.sin(yaw), cx, cy

    def rot(self, x, y):
        dx, dy = x - self.cx, y - self.cy
        return dx * self.c - dy * self.s, dx * self.s + dy * self.c

    def p(self, x, y, z):
        xr, yr = self.rot(x, y)
        return (xr - yr) * .866 * S, (xr + yr) * .5 * S - z * S

    def depth(self, x, y):
        xr, yr = self.rot(x, y)
        return xr + yr

    def poly(self, pts, fill, extra=""):
        return '<polygon points="' + " ".join(f"{a:.1f},{b:.1f}" for a, b in pts) + f'" fill="{fill}"{extra}/>'

    def box(self, x, y, z0, w, d, h, color):
        """Top plus the side faces that face this camera, lit from the camera's upper left."""
        z1 = z0 + h
        b = [(x, y), (x + w, y), (x + w, y + d), (x, y + d)]
        out = []
        for (ax, ay), (bx, by), (nx, ny) in ((b[0], b[1], (0, -1)), (b[1], b[2], (1, 0)),
                                             (b[2], b[3], (0, 1)), (b[3], b[0], (-1, 0))):
            nxr, nyr = nx * self.c - ny * self.s, nx * self.s + ny * self.c
            if nxr + nyr <= 0:
                continue
            f = .58 + .26 * (nyr - nxr) / 2 + .1
            out.append(self.poly([self.p(ax, ay, z0), self.p(bx, by, z0), self.p(bx, by, z1), self.p(ax, ay, z1)],
                                 shade(color, f)))
        out.append(self.poly([self.p(px, py, z1) for px, py in b], shade(color, 1.12)))
        return "".join(out)


# ------------------------------------------------------------------ the city
def layout(days, months):
    """Place each day of the last 12 months on a lot. Returns lots and districts."""
    lots, districts = [], []
    keys = list(months.keys())
    for i, (y, m) in enumerate(keys):
        col, row = i % 4, i // 4
        ox, oy = col * (DIST_W + GAP), row * (DIST_D + GAP)
        districts.append(dict(x=ox, y=oy, label=f"{dt.date(y, m, 1):%b}".upper(), total=months[(y, m)]))
        first = dt.date(y, m, 1)
        for d, v in days:
            if (d.year, d.month) != (y, m):
                continue
            week = (d.day + first.weekday() - 1) // 7
            lots.append(dict(date=d, c=v, x=ox + d.weekday(), y=oy + week))
    return lots, districts


def lot_parts(v, lot, peak):
    """Draw one lot from this view. Returns SVG."""
    x, y, c = lot["x"], lot["y"], lot["c"]
    if c == 0:
        k = (lot["date"].toordinal() * 2654435761) % 97          # stable per day
        if k < 22:
            return ""                                             # open lawn
        pts = [(x + .5, y + .5, 1 + (k % 5) * .12)] if k < 75 else [(x + .3, y + .35, .9), (x + .7, y + .7, 1.15)]
        out = []
        for tx, ty, sc in pts:
            p = v.p(tx, ty, 0)
            out.append(f'<use href="#tree" transform="translate({p[0]:.1f},{p[1]:.1f}) scale({sc:.2f})"/>')
        return "".join(out)
    h = height(c)
    out = [v.poly([v.p(x + .06, y + .06, 0), v.p(x + .94, y + .06, 0), v.p(x + .94, y + .94, 0), v.p(x + .06, y + .94, 0)], PAD)]
    if c <= 3:
        out += [v.box(x + .2, y + .2, 0, .6, .6, h, HOUSE), v.box(x + .16, y + .16, h, .68, .68, .08, ROOF)]
    elif c <= 9:
        out += [v.box(x + .12, y + .2, 0, .76, .6, h, BRICK), v.box(x + .12, y + .2, h, .76, .6, .05, ROOF),
                v.box(x + .62, y + .3, 0, .16, .16, h + .8, STACK), v.box(x + .6, y + .28, h + .55, .2, .2, .06, GOLD)]
        top = v.p(x + .7, y + .38, h + .86)
        out.append(f'<use href="#smoke" x="{top[0]:.1f}" y="{top[1]:.1f}" style="animation-delay:-{(x * 7 + y * 3) % 10 * .23:.2f}s" class="puff"/>')
    elif c <= 19:
        out += [v.box(x + .1, y + .1, 0, .8, .8, h * .6, TEAL), v.box(x + .08, y + .08, h * .6, .84, .84, .05, GOLD),
                v.box(x + .2, y + .2, h * .6, .6, .6, h * .4, TEAL), v.box(x + .3, y + .3, h, .4, .4, .12, GOLD)]
    else:
        out += [v.box(x + .08, y + .08, 0, .84, .84, h * .5, BLUE), v.box(x + .06, y + .06, h * .5, .88, .88, .05, GOLD),
                v.box(x + .18, y + .18, h * .5, .64, .64, h * .3, BLUE), v.box(x + .16, y + .16, h * .8, .68, .68, .05, GOLD),
                v.box(x + .28, y + .28, h * .8, .44, .44, h * .2, BLUE),
                v.box(x + .46, y + .46, h, .08, .08, .7 if lot is peak else .4, GOLD)]
    return "".join(out)


# ------------------------------------------------------------------ the swing
def roof(lot):
    return height(lot["c"]) + (.12 if lot["c"] <= 3 else .05 if lot["c"] <= 19 else 0)


def journey(lots):
    """Hand positions per frame in world space: (x, y, z, anchor or None)."""
    by_month = {}
    for l in lots:
        if l["c"] > 0:
            by_month.setdefault((l["date"].year, l["date"].month), []).append(l)
    stops = []
    for k in sorted(by_month):
        stops += sorted(by_month[k], key=lambda l: -l["c"])[:2]
    stops.sort(key=lambda l: l["date"])
    tall = [l for l in lots if l["c"] > 0]

    frames = []
    feet = lambda l: (l["x"] + .5, l["y"] + .5, roof(l))
    cur = (stops[0]["x"] - 4, stops[0]["y"] - 2, 3.0)
    for i, lot in enumerate(stops):
        nxt = feet(lot)
        d = math.dist(cur[:2], nxt[:2])
        mid = ((cur[0] + nxt[0]) / 2, (cur[1] + nxt[1]) / 2)
        hi = max(cur[2], nxt[2])
        cands = [l for l in tall if roof(l) >= hi + .4 and math.dist((l["x"] + .5, l["y"] + .5), mid) <= max(1.6, .6 * d)]
        if cands:
            a = max(cands, key=roof)
            anchor = (a["x"] + .5, a["y"] + .5, roof(a))
        else:
            anchor = (mid[0], mid[1], hi + .45 * d + 1.6)
        n = max(6, min(16, round(d * 1.4)))
        for k in range(1, n + 1):
            t = k / n
            e = .5 - .5 * math.cos(math.pi * t)
            x = cur[0] + (nxt[0] - cur[0]) * e
            y = cur[1] + (nxt[1] - cur[1]) * e
            z = cur[2] + (nxt[2] - cur[2]) * e + BODY - min(.3 * d, 1.3) * math.sin(math.pi * t) + .5 * math.sin(math.pi * t) ** 6
            z = max(z, BODY + .15)
            frames.append((x, y, z, anchor if t < .86 else None))
        frames += [(nxt[0], nxt[1], nxt[2] + BODY, None)] * 2
        cur = nxt
    frames += [(cur[0], cur[1], cur[2] + BODY, None)] * 36
    return frames, stops


# ------------------------------------------------------------------ film
def shots(n):
    """(view index, first frame, last frame, camera mode, zoom)."""
    c = [0, round(n * .2), round(n * .48), round(n * .74), n - 30, n]
    return [(0, c[0], c[1], "wide", 1.0), (1, c[1], c[2], "follow", 2.5), (2, c[2], c[3], "follow", 1.8),
            (1, c[3], c[4], "follow", 2.7), (1, c[4], c[5], "pullback", 2.7)]


def smooth(pts, k=7):
    out = []
    for i in range(len(pts)):
        win = pts[max(0, i - k):i + k + 1]
        out.append((sum(p[0] for p in win) / len(win), sum(p[1] for p in win) / len(win)))
    return out


def city(s, data):
    days, months = s["days"], s["months"]
    lots, districts = layout(days, months)
    cx = (4 * (DIST_W + GAP) - GAP) / 2
    cy = (3 * (DIST_D + GAP) - GAP) / 2
    views = [View(y, cx, cy) for y in YAWS]
    peak = max(lots, key=lambda l: l["c"])
    frames, stops = journey(lots)
    n = len(frames)
    dur = f"{n / FPS:.2f}s"
    plan = shots(n)

    # the unbuilt world around the city: dark blocks, like a model on a table
    void = []
    for gx in range(-8, int(2 * cx) + 8, 2):
        for gy in range(-8, int(2 * cy) + 8, 2):
            if -2 <= gx <= 2 * cx + 1 and -2 <= gy <= 2 * cy + 1:
                continue
            k = (gx * 73856093 ^ gy * 19349663) % 100
            if k < 62:
                void.append((gx + (k % 3) * .2, gy + (k % 2) * .3, .3 + (k % 7) * .22))

    layers = []
    for vi, v in enumerate(views):
        # ground, district plates with gold road edges, month labels
        R = 9
        g = [v.poly([v.p(-R, -R, 0), v.p(2 * cx + R, -R, 0), v.p(2 * cx + R, 2 * cy + R, 0), v.p(-R, 2 * cy + R, 0)], GROUND)]
        g += [b for _, b in sorted(((v.depth(bx + .7, by + .7), v.box(bx, by, 0, 1.4, 1.4, bh, VOID)) for bx, by, bh in void), key=lambda q: q[0])]
        for dd in districts:
            x0, y0 = dd["x"] - .25, dd["y"] - .25
            pts = [v.p(x0, y0, 0), v.p(x0 + DIST_W + .5, y0, 0), v.p(x0 + DIST_W + .5, y0 + DIST_D + .5, 0), v.p(x0, y0 + DIST_D + .5, 0)]
            g.append(v.poly(pts, PLATE, f' stroke="{ROAD_LINE}" stroke-opacity=".55" stroke-width=".8"'))
        # lots, back to front for this camera
        for lot in sorted(lots, key=lambda l: v.depth(l["x"] + .5, l["y"] + .5)):
            g.append(lot_parts(v, lot, peak))
        for dd in districts:
            corners = [(dd["x"] - .25 + a, dd["y"] - .25 + b) for a in (0, DIST_W + .5) for b in (0, DIST_D + .5)]
            fx, fy = max(corners, key=lambda q: v.depth(*q))
            p = v.p(fx, fy, 0)
            g.append(f'<text x="{p[0]:.0f}" y="{p[1] + 13:.0f}" font-size="6.5" font-weight="700" fill="{GOLD}" '
                     f'text-anchor="middle" opacity=".85" letter-spacing=".8">{dd["label"]} · {dd["total"]}</text>')

        # me and the line, in this camera's projection
        hand = [v.p(x, y, z) for x, y, z, _ in frames]
        anc = [v.p(*a) if a else None for *_, a in frames]
        rot = []
        for (hx, hy), a in zip(hand, anc):
            rot.append(-math.degrees(math.atan2(hx - a[0], hy - a[1])) if a else 0)
        anim = f'dur="{dur}" begin=".6s" calcMode="discrete" repeatCount="indefinite"'
        lx = lambda i: ";".join(f"{(a if a else h)[i]:.1f}" for h, a in zip(hand, anc))
        hx = lambda i: ";".join(f"{h[i]:.1f}" for h in hand)
        g.append(f'<line x1="0" y1="0" x2="0" y2="0" stroke="{theme.PAPER}" stroke-opacity=".9" stroke-width="1.1" vector-effect="non-scaling-stroke">'
                 f'<animate attributeName="x1" values="{lx(0)}" {anim}/><animate attributeName="y1" values="{lx(1)}" {anim}/>'
                 f'<animate attributeName="x2" values="{hx(0)}" {anim}/><animate attributeName="y2" values="{hx(1)}" {anim}/></line>')
        g.append(f'<g transform="translate(-999,-999)">'
                 f'<animateTransform attributeName="transform" type="translate" values="{";".join(f"{a:.1f},{b:.1f}" for a, b in hand)}" {anim}/>'
                 f'<animateTransform attributeName="transform" type="rotate" values="{";".join(f"{r:.0f}" for r in rot)}" {anim} additive="sum"/>'
                 f'<animateTransform attributeName="transform" type="scale" values="{SPRITE_SCALE:.3f}" {anim} additive="sum"/>'
                 f'<use href="#me"/></g>')

        # this camera's moves across the whole film
        follow = smooth(hand)
        cam = []
        for f in range(n):
            sh = next(p for p in plan if p[1] <= f < p[2])
            _, a, b, mode, zoom = sh
            t = (f - a) / max(1, b - a)
            if mode == "wide":
                z, c = 1.0 + .12 * t, (0, -30)
            elif mode == "follow":
                z, c = zoom, (follow[f][0], follow[f][1] - 10)
            else:
                z = zoom + (1.0 - zoom) * (.5 - .5 * math.cos(math.pi * t))
                c = (follow[f][0] * (1 - t), (follow[f][1] - 10) * (1 - t) - 30 * t)
            cam.append((W / 2 - z * c[0], H / 2 + 14 - z * c[1], z))
        canim = f'dur="{dur}" begin=".6s" repeatCount="indefinite"'
        vis = []
        times = []
        for i, (vv, a, b, _, _) in enumerate(plan):
            times.append(a / n)
            vis.append("1" if vv == vi else "0")
        layers.append(
            f'<g opacity="{"1" if vi == 0 else "0"}"><animate attributeName="opacity" values="{";".join(vis)}" '
            f'keyTimes="{";".join(f"{t:.4f}" for t in times)}" calcMode="discrete" {canim}/>'
            f'<g transform="translate({W / 2},{H / 2 - 16})">'
            f'<animateTransform attributeName="transform" type="translate" values="{";".join(f"{a:.1f},{b:.1f}" for a, b, _ in cam)}" {canim}/>'
            f'<animateTransform attributeName="transform" type="scale" values="{";".join(f"{z:.3f}" for _, _, z in cam)}" {canim} additive="sum"/>'
            + "".join(g) + '</g></g>')

    sprite = tiny_me.sprite_svg()
    defs = (f'<defs><symbol id="me" overflow="visible">{sprite}</symbol>'
            # a boxy cypress, like the reference's trees
            '<symbol id="tree" overflow="visible">'
            '<polygon points="0,-1.5 -3,-3 -3,-12 0,-10.5" fill="#6f8f3a"/><polygon points="0,-1.5 3,-3 3,-12 0,-10.5" fill="#4f6b2c"/>'
            '<polygon points="0,-10.5 -3,-12 0,-13.5 3,-12" fill="#9cc04e"/></symbol>'
            '<symbol id="smoke" overflow="visible"><g fill="#d9dde6"><rect x="-2.5" y="-6" width="5" height="5"/>'
            '<rect x="-4" y="-11" width="6" height="6" opacity=".85"/><rect x="-1" y="-16" width="5" height="5" opacity=".6"/></g></symbol></defs>')
    css = ("<style>.puff{animation:puff 2.2s steps(5) infinite}"
           "@keyframes puff{from{transform:translateY(2px);opacity:.95}to{transform:translateY(-9px);opacity:.2}}"
           "@media (prefers-reduced-motion:reduce){.puff{animation:none}}</style>")
    best_d, best_v = s["best_day"]
    hud = (f'<rect x="1" y="1" width="{W}" height="54" fill="#0b0a14" opacity=".72"/>'
           f'<text x="28" y="34" font-size="17" font-weight="600" fill="{theme.PAPER}">A year in the city</text>'
           f'<text x="{W - 34}" y="32" font-size="12" fill="{theme.DIM}" text-anchor="end">@{data["login"]} · updated {s["today"].isoformat()}</text>'
           f'<rect x="1" y="{H - 34}" width="{W}" height="34" fill="#0b0a14" opacity=".72"/>'
           f'<text x="28" y="{H - 12}" font-size="12" fill="{theme.MUTED}">Each building is a day of my commits, each district a month. '
           f'Tallest: {best_d.day} {best_d:%b}, {best_v}. Rebuilt every 6 hours.</text>')
    inner = css + defs + "".join(layers) + hud
    return theme.svg(W + 7, H + 7, inner, f"A miniature city built from {s['total']} contributions over 12 months, "
                     f"with a tiny pixel me swinging across it", shadow=theme.CYAN)


def main():
    import build_metrics as bm
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    data = bm.fetch_live("hasishinfant", token)
    s = bm.analyse(data)
    out = os.path.join(os.path.dirname(__file__), "..", "metrics", "city.svg")
    with open(out, "w", encoding="utf-8") as f:
        f.write(city(s, data))
    print(f"metrics/city.svg ({os.path.getsize(out) // 1024} KB)")


if __name__ == "__main__":
    main()
