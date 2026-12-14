"""Shared look for every SVG on the profile: a comic-book glitch style.

Ink-dark panels with a hard offset shadow, halftone dots, misprinted
cyan/magenta copies of display text that jitter on "twos" (stepped
animation), occasional slice glitches, scanlines and stickers.
Standard library only.
"""
import math
import random
from xml.sax.saxutils import escape

INK, PANEL, PANEL2 = "#0b0a14", "#12101f", "#1a1630"
PAPER, MUTED, DIM, LINE = "#f4f1ea", "#a9a3c0", "#6f6a88", "#2e2846"
MAG, CYAN, YEL, PURP = "#ff2e88", "#00e5ff", "#ffe14d", "#8b5cf6"

DISPLAY = "Impact,Haettenschweiler,'Arial Narrow Bold','Arial Black',sans-serif"
BODY = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace"

CSS = f"""
  text{{font-family:{BODY}}}
  .d{{font-family:{DISPLAY};letter-spacing:.5px}}
  .mono{{font-family:{MONO}}}
  .gc{{animation:gc 1.8s steps(1) infinite}}
  .gm{{animation:gm 1.8s steps(1) infinite}}
  @keyframes gc{{0%{{transform:translate(-3px,0)}}17%{{transform:translate(-4px,1px)}}33%{{transform:translate(-2px,-1px)}}50%{{transform:translate(-3px,1px)}}67%{{transform:translate(-5px,0)}}83%{{transform:translate(-2px,0)}}}}
  @keyframes gm{{0%{{transform:translate(3px,1px)}}17%{{transform:translate(2px,0)}}33%{{transform:translate(4px,1px)}}50%{{transform:translate(3px,-1px)}}67%{{transform:translate(2px,1px)}}83%{{transform:translate(5px,0)}}}}
  .shake{{animation:shake 4.2s steps(1) infinite}}
  @keyframes shake{{0%,90%{{transform:none}}91%{{transform:translate(3px,0) skewX(-6deg)}}93%{{transform:translate(-3px,0)}}95%{{transform:translate(1px,0) skewX(4deg)}}96%{{transform:none}}}}
  .sl{{opacity:0;animation:sl 4.2s steps(1) infinite}}
  .sl2{{opacity:0;animation:sl2 4.2s steps(1) infinite}}
  @keyframes sl{{0%,90%{{opacity:0}}91%{{opacity:1;transform:translate(16px,0)}}93%{{opacity:1;transform:translate(-11px,0)}}95%{{opacity:1;transform:translate(6px,0)}}96%,100%{{opacity:0}}}}
  @keyframes sl2{{0%,91%{{opacity:0}}92%{{opacity:1;transform:translate(-14px,0)}}94%{{opacity:1;transform:translate(9px,0)}}95%,100%{{opacity:0}}}}
  .wob{{animation:wob 1.1s steps(1) infinite;transform-box:fill-box;transform-origin:center}}
  @keyframes wob{{0%{{transform:rotate(-2.5deg)}}50%{{transform:rotate(2deg) scale(1.03)}}}}
  .bob{{animation:bob 1.4s steps(1) infinite;transform-box:fill-box;transform-origin:center}}
  @keyframes bob{{0%{{transform:translateY(0)}}50%{{transform:translateY(-2px)}}}}
  .draw{{stroke-dasharray:1;stroke-dashoffset:1;animation:draw 1.1s steps(9) .4s forwards}}
  @keyframes draw{{to{{stroke-dashoffset:0}}}}
  .blink{{animation:blink 1s steps(1) infinite}}
  @keyframes blink{{50%{{opacity:0}}}}
  .pulse{{animation:pulse 1.2s steps(2) infinite}}
  @keyframes pulse{{50%{{opacity:.2}}}}
  .flow{{animation:flow 1.6s linear infinite}}
  @keyframes flow{{to{{stroke-dashoffset:-36}}}}
  @media (prefers-reduced-motion:reduce){{*{{animation:none!important}}.draw{{stroke-dashoffset:0}}}}
"""


def text_w(s, size, display=False):
    """Rough rendered width of s, good enough to size boxes."""
    if display:
        return len(s) * size * 0.5
    return sum(0.68 if c.isupper() or c.isdigit() else 0.55 for c in s) * size


def defs(w, h):
    """Patterns every file shares: halftone dots, scanlines, a fade."""
    return f"""<defs>
<pattern id="htm" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="4.5" cy="4.5" r="2.1" fill="{MAG}"/></pattern>
<pattern id="htc" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(15)"><circle cx="4.5" cy="4.5" r="1.9" fill="{CYAN}"/></pattern>
<pattern id="hty" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="4" cy="4" r="1.6" fill="{YEL}"/></pattern>
<pattern id="htp" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(60)"><circle cx="4.5" cy="4.5" r="2" fill="{PURP}"/></pattern>
<pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1" fill="#fff" opacity=".035"/></pattern>
<radialGradient id="fade"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".55" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<clipPath id="panel"><rect x="1" y="1" width="{w}" height="{h}" rx="6"/></clipPath>
</defs>"""


_ht_n = [0]


def halftone(cx, cy, r, pattern="htm", opacity=1):
    """A patch of halftone dots that fades out from its centre."""
    _ht_n[0] += 1
    m = f"hm{_ht_n[0]}"
    return (f'<mask id="{m}"><circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#fade)"/></mask>'
            f'<rect x="{cx - r}" y="{cy - r}" width="{2 * r}" height="{2 * r}" fill="url(#{pattern})" mask="url(#{m})" opacity="{opacity}"/>')


def svg(w, h, inner, label, shadow=MAG, off=7):
    """Comic panel: hard offset shadow, ink panel, scanlines, paper border."""
    pw, ph = w - off - 2, h - off - 2
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="{escape(label)}">
<style>{CSS}</style>
{defs(pw, ph)}
<rect x="{off + 1}" y="{off + 1}" width="{pw}" height="{ph}" rx="6" fill="{shadow}"/>
<g clip-path="url(#panel)">
<rect x="1" y="1" width="{pw}" height="{ph}" fill="{PANEL}"/>
{inner}
<rect x="1" y="1" width="{pw}" height="{ph}" fill="url(#scan)"/>
</g>
<rect x="1" y="1" width="{pw}" height="{ph}" rx="6" fill="none" stroke="{PAPER}" stroke-width="2.5"/>
</svg>'''


_g_n = [0]


def glitch(x, y, s, size, fill=PAPER, skew=-7, length=None, anchor="start"):
    """Display text with jittering cyan/magenta misprints and slice glitches."""
    _g_n[0] += 1
    n = _g_n[0]
    s = escape(s)
    ln = f' textLength="{length:.0f}" lengthAdjust="spacingAndGlyphs"' if length else ""
    t = f'font-size="{size}" text-anchor="{anchor}"{ln}'
    top, mid = -size * 0.72, -size * 0.36
    return (f'<clipPath id="b{n}a"><rect x="-2000" y="{top:.0f}" width="4000" height="{size * 0.16:.0f}"/></clipPath>'
            f'<clipPath id="b{n}b"><rect x="-2000" y="{mid:.0f}" width="4000" height="{size * 0.12:.0f}"/></clipPath>'
            f'<g transform="translate({x},{y}) skewX({skew})">'
            f'<text {t} class="d gc" fill="{CYAN}" opacity=".9">{s}</text>'
            f'<text {t} class="d gm" fill="{MAG}" opacity=".9">{s}</text>'
            f'<g class="shake"><text {t} class="d" fill="{fill}" stroke="{INK}" stroke-width="{max(size * .025, 1):.1f}" paint-order="stroke">{s}</text></g>'
            f'<g clip-path="url(#b{n}a)"><text {t} class="d sl" fill="{CYAN}">{s}</text></g>'
            f'<g clip-path="url(#b{n}b)"><text {t} class="d sl2" fill="{YEL}">{s}</text></g>'
            f'</g>')


def sticker(x, y, s, size=13, fill=YEL, color=INK, rot=-3, pad=10, h=None, cls="", dot=None):
    """A tilted label with an ink outline and hard shadow. Returns (svg, width)."""
    w = text_w(s, size, display=True) + 2 * pad + (14 if dot else 0)
    h = h or size + 12
    cx, cy = x + w / 2, y + h / 2
    tx = x + pad + (14 if dot else 0)
    dot_svg = f'<circle class="pulse" cx="{x + pad + 4}" cy="{cy}" r="4" fill="{dot}" stroke="{INK}" stroke-width="1.2"/>' if dot else ""
    out = (f'<g transform="rotate({rot} {cx:.0f} {cy:.0f})"><g class="{cls}">'
           f'<rect x="{x + 3:.0f}" y="{y + 3:.0f}" width="{w:.0f}" height="{h}" rx="2" fill="{INK}"/>'
           f'<rect x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="{h}" rx="2" fill="{fill}" stroke="{INK}" stroke-width="2"/>'
           f'{dot_svg}<text x="{tx:.0f}" y="{cy + size * .36:.1f}" class="d" font-size="{size}" fill="{color}" '
           f'textLength="{w - 2 * pad - (14 if dot else 0):.0f}" lengthAdjust="spacingAndGlyphs">{escape(s)}</text></g></g>')
    return out, w


def starburst(cx, cy, r1, r2, n, fill, stroke=INK, seed=1):
    rnd = random.Random(seed)
    pts = []
    for i in range(2 * n):
        a = math.pi * i / n
        r = (r1 if i % 2 == 0 else r2) * (1 + rnd.uniform(-.06, .06))
        pts.append(f"{cx + r * math.cos(a):.1f},{cy + r * math.sin(a):.1f}")
    return f'<polygon points="{" ".join(pts)}" fill="{fill}" stroke="{stroke}" stroke-width="3" stroke-linejoin="round"/>'


def splat(cx, cy, r, color, seed=1):
    """A paint splatter: a blob, satellite drops and a drip or two."""
    rnd = random.Random(seed)
    out = [f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{color}"/>']
    for _ in range(9):
        a = rnd.uniform(0, 2 * math.pi)
        d = r * rnd.uniform(1.1, 2.4)
        out.append(f'<circle cx="{cx + d * math.cos(a):.1f}" cy="{cy + d * math.sin(a):.1f}" r="{r * rnd.uniform(.12, .38):.1f}" fill="{color}"/>')
    for _ in range(2):
        dx = rnd.uniform(-r * .6, r * .6)
        ln = r * rnd.uniform(1.2, 2.6)
        out.append(f'<rect x="{cx + dx - 2:.1f}" y="{cy:.1f}" width="4" height="{ln:.1f}" rx="2" fill="{color}"/>'
                   f'<circle cx="{cx + dx:.1f}" cy="{cy + ln:.1f}" r="3.4" fill="{color}"/>')
    return f'<g opacity=".9">{"".join(out)}</g>'


def scribble(x1, x2, y, color, seed=1, width=5, amp=5):
    """A hand-sprayed underline that draws itself."""
    rnd = random.Random(seed)
    pts, x = [f"M{x1},{y}"], x1
    while x < x2:
        nx = min(x + rnd.uniform(28, 46), x2)
        pts.append(f"Q{(x + nx) / 2:.0f},{y + rnd.uniform(-amp, amp):.0f} {nx:.0f},{y + rnd.uniform(-amp / 2, amp / 2):.0f}")
        x = nx
    return f'<path class="draw" pathLength="1" d="{" ".join(pts)}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linecap="round"/>'


def speedlines(cx, cy, r1, r2, n=40, color=PAPER, opacity=.07):
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        w = 2.5 if i % 3 == 0 else 1
        out.append(f'<line x1="{cx + r1 * math.cos(a):.0f}" y1="{cy + r1 * math.sin(a):.0f}" x2="{cx + r2 * math.cos(a):.0f}" y2="{cy + r2 * math.sin(a):.0f}" stroke="{color}" stroke-width="{w}"/>')
    return f'<g opacity="{opacity}">{"".join(out)}</g>'


def glitch_bar(w, h, color=CYAN):
    """A thin bar that jumps around the panel in steps, like a bad signal."""
    ys = ";".join(f"0 {h * f:.0f}" for f in (.08, .62, .3, .85, .15, .5, .72, .4))
    return (f'<rect x="0" y="0" width="{w}" height="6" fill="{color}" opacity=".12">'
            f'<animateTransform attributeName="transform" type="translate" values="{ys}" dur="2.4s" calcMode="discrete" repeatCount="indefinite"/></rect>')
