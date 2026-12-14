"""A tiny pixel me that swings across the monthly contribution towers.

Each swing hangs from the top of a real month's tower; quiet months are
crossed in a jump, and the run ends standing on the current month's roof.
Frames are precomputed and played at 12 fps ("on twos"), so the motion
steps like hand-drawn animation. Pure SVG/SMIL, so it plays inside a README.
"""
import math

from theme import CYAN, MAG, PAPER

U = 1.7  # one sprite pixel
# hand at the top (holding the line), body hanging below it
SPRITE = [
    "........s..",
    "........s..",
    "...hhhh.s..",
    "..hhhhhhs..",
    ".hhhhhhhs..",
    "..hsssshs..",
    "..sgsgsst..",
    "..sssssst..",
    "..bsssbtt..",
    ".tttttttt..",
    "s.tttttt...",
    "s.tttttt...",
    "..pp..pp...",
    "..pp..pp...",
    "..pp..pp...",
    ".ww...ww...",
]
COLORS = {"s": "#a8714f", "h": "#1b1625", "g": "#e6f7ff", "b": "#2a1f22",
          "t": "#26223a", "p": "#3d4f7a", "w": "#f4f1ea"}
HAND_COL = 8
SPRITE_H = len(SPRITE) * U
SKY_TOP = 58  # highest the hand may go, below the card's title row


def _rects(fill=None):
    out = []
    for r, row in enumerate(SPRITE):
        for c, ch in enumerate(row):
            if ch == ".":
                continue
            x, y = (c - HAND_COL - .5) * U, r * U
            out.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{U + .05:.2f}" height="{U + .05:.2f}" fill="{fill or COLORS[ch]}"/>')
    return "".join(out)


def sprite_svg():
    """The sprite with a misprinted cyan/magenta ghost, like a bad print run."""
    return (f'<g transform="translate(-1.1,0)" opacity=".6">{_rects(CYAN)}</g>'
            f'<g transform="translate(1.1,.5)" opacity=".6">{_rects(MAG)}</g>'
            f'{_rects()}')


def _frames(towers, base, half_w=17):
    """towers: [(x_centre, roof_y, bricks)] in month order; the last is now.

    Returns frames of (hand_x, hand_y, rotation_deg, anchor or None). Taller
    next tower: fire a line at its roof corner and zip up. Same height, lower,
    or across an empty month: swing off this roof's edge on a paying-out line
    and land. The figure only ever moves through open sky.
    """
    frames = []
    roofs = [(x, y) for x, y, n in towers[:-1] if n > 0] + [towers[-1][:2]]

    def stand(x, roof, n=2):
        frames.extend([(x, roof - SPRITE_H, 0, None)] * n)

    def hop(a, b, height):
        n = max(4, round(math.dist(a, b) / 16))
        for i in range(1, n + 1):
            t = i / n
            frames.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - height * math.sin(math.pi * t),
                           -18 * math.sin(math.pi * t), None))

    x, roof = -30.0, 120.0
    hop((x, roof - SPRITE_H), (roofs[0][0], roofs[0][1] - SPRITE_H), 50)
    x, roof = roofs[0]
    stand(x, roof, 3)
    for nx, nroof in roofs[1:]:
        hand = (x, roof - SPRITE_H)
        target = (nx, nroof - SPRITE_H)
        if nroof < roof - 18:
            # zip: line to the taller tower's top-left corner, pull up, vault on
            anchor = (nx - half_w, nroof)
            grab = (anchor[0] - 4, anchor[1] - 2)
            n = max(5, round(math.dist(hand, grab) / 14))
            for i in range(1, n + 1):
                t = (i / n) ** 1.6
                hx, hy = hand[0] + (grab[0] - hand[0]) * t, hand[1] + (grab[1] - hand[1]) * t
                lean = math.degrees(math.atan2(hx - anchor[0], anchor[1] - hy)) * .5
                frames.append((hx, hy, lean, anchor))
            hop(grab, target, 10)
        else:
            # swing off the right edge of this roof, line paying out, land on the next
            anchor = (x + half_w, roof)
            r0, r1 = math.dist(anchor, hand), math.dist(anchor, target)
            a0 = math.atan2(hand[1] - anchor[1], hand[0] - anchor[0])
            a1 = math.atan2(target[1] - anchor[1], target[0] - anchor[0])
            n = max(8, round(math.dist(hand, target) / 9))
            for i in range(1, n + 1):
                t = i / n
                e = .5 - .5 * math.cos(math.pi * t)          # slow start, slow landing
                ang = a0 + (a1 - a0) * e
                r = r0 + (r1 - r0) * e + 16 * math.sin(math.pi * t)  # bow outward, clear of the roof
                hx = min(anchor[0] + r * math.cos(ang), nx + half_w)   # never past the landing roof
                hy = max(anchor[1] + r * math.sin(ang), SKY_TOP)       # never into the title
                frames.append((hx, hy,
                               -25 * math.sin(math.pi * t), anchor if t < .85 else None))
        x, roof = nx, nroof
        stand(x, roof)
    stand(x, roof, 34)                                   # rest on this month's roof
    frames += [(-60, -60, 0, None)] * 6                  # off stage, then loop
    return frames, (x, roof - SPRITE_H)


def layer(towers, base, begin=2.4):
    """SVG for the swinging me plus the line; also returns where it lands."""
    frames, land = _frames(towers, base)
    dur = f"{len(frames) / 12:.2f}s"
    tr = ";".join(f"{x:.1f},{y:.1f}" for x, y, _, _ in frames)
    rot = ";".join(f"{r:.1f}" for _, _, r, _ in frames)

    def line_vals(i):
        vals = []
        for x, y, _, a in frames:
            if a:
                vals.append(f"{(a[0], a[1], x, y)[i]:.1f}")
            else:
                vals.append(f"{(x, y, x, y)[i]:.1f}")
        return ";".join(vals)

    anim = f'dur="{dur}" begin="{begin}s" calcMode="discrete" repeatCount="indefinite"'
    line = (f'<line x1="-60" y1="-60" x2="-60" y2="-60" stroke="{PAPER}" stroke-opacity=".85" stroke-width="1.3">'
            + "".join(f'<animate attributeName="{n}" values="{line_vals(i)}" {anim}/>'
                      for i, n in enumerate(("x1", "y1", "x2", "y2")))
            + '</line>')
    me = (f'<g transform="translate(-60,-60)">'
          f'<animateTransform attributeName="transform" type="translate" values="{tr}" {anim}/>'
          f'<animateTransform attributeName="transform" type="rotate" values="{rot}" {anim} additive="sum"/>'
          f'{sprite_svg()}</g>')
    return line + me, land
