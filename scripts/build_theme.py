#!/usr/bin/env python3
"""The README's hero banner: my photo on one side, who I am on the other.
Run after changing any text or the photo here; the workflow does not need it.

  python scripts/build_theme.py                      # portrait photo
  HERO_PHOTO=stage python scripts/build_theme.py     # on-stage demo photo
"""
import base64
import os

from theme import CYAN, DIM, MAG, MUTED, PAPER, glitch, halftone, svg

ROOT = os.path.join(os.path.dirname(__file__), "..")
W, H = 840, 300

PHOTOS = {
    # file, size, crop (x, y, height), which side, caption
    "stage": dict(file="assets/photo-stage.jpg", size=(1024, 768), crop=(30, 165, 400), side="left",
                  caption="on stage, demoing NeoScholar AI"),
    "portrait": dict(file="assets/photo-portrait.jpg", size=(480, 640), crop=(0, 70, 470), side="right",
                     caption=""),
}


def photo_layer(p):
    data = base64.b64encode(open(os.path.join(ROOT, p["file"]), "rb").read()).decode()
    pw_, ph_ = p["size"]
    cx, cy, ch = p["crop"]
    s = H / ch
    w, h = pw_ * s, ph_ * s
    vis = min(w - cx * s, 420)                       # visible photo width
    left = p["side"] == "left"
    x0 = (-cx * s) if left else (W - vis - cx * s)
    y0 = -cy * s
    px0, px1 = (0, vis) if left else (W - vis, W)
    href = f"data:image/jpeg;base64,{data}"
    # duotone: shadows deep indigo, highlights a muted warm tone, so busy backgrounds calm down
    duo = ("<filter id='duo' color-interpolation-filters='sRGB'><feColorMatrix type='matrix' values='"
           ".24 .47 .09 0 .05  .19 .38 .07 0 .035  .13 .25 .05 0 .13  0 0 0 1 0'/></filter>")

    def ghost(col):
        r, g, b = (int(col[i:i + 2], 16) / 255 for i in (1, 3, 5))
        return (f"<filter id='g{col[1:]}' color-interpolation-filters='sRGB'><feColorMatrix type='matrix' "
                f"values='0 0 0 0 {r:.2f}  0 0 0 0 {g:.2f}  0 0 0 0 {b:.2f}  .3 .6 .1 0 0'/></filter>")

    a, b = ("1", "0") if left else ("0", "1")
    soft = 150 / vis
    fade = (f"<linearGradient id='pfadeg' x1='{0 if left else 1}' x2='{1 if left else 0}'>"
            f"<stop offset='0' stop-color='#fff'/><stop offset='{1 - soft:.2f}' stop-color='#fff'/>"
            f"<stop offset='1' stop-color='#fff' stop-opacity='0'/></linearGradient>"
            f"<mask id='pfade' maskUnits='userSpaceOnUse' x='0' y='0' width='{W}' height='{H}'>"
            f"<rect x='{px0:.0f}' y='0' width='{vis:.0f}' height='{H}' fill='url(#pfadeg)'/></mask>"
            "<radialGradient id='vig' cx='.5' cy='.45' r='.75'><stop offset='.55' stop-color='#0b0a14' stop-opacity='0'/>"
            "<stop offset='1' stop-color='#0b0a14' stop-opacity='.75'/></radialGradient>")
    return (f"<defs>{duo}{ghost(CYAN)}{ghost(MAG)}{fade}"
            f'<image id="ph" href="{href}" x="{x0:.1f}" y="{y0:.1f}" width="{w:.1f}" height="{h:.1f}" preserveAspectRatio="none"/></defs>'
            f'<g mask="url(#pfade)">'
            f'<use href="#ph" filter="url(#g{CYAN[1:]})" opacity=".3" class="gc"/>'
            f'<use href="#ph" filter="url(#g{MAG[1:]})" opacity=".25" class="gm"/>'
            f'<use href="#ph" filter="url(#duo)"/>'
            f'<rect x="{px0:.0f}" y="0" width="{vis:.0f}" height="{H}" fill="url(#vig)"/>'
            f'</g>'), (px0, px1)


def hero(which):
    p = PHOTOS[which]
    photo, (px0, px1) = photo_layer(p)
    left = p["side"] == "left"
    tx = px1 + 24 if left else 44
    inner = [
        '<defs><radialGradient id="lamp" cx="{}" cy=".1" r=".9">'.format(".25" if left else ".8")
        + '<stop offset="0" stop-color="#ffb86b" stop-opacity=".14"/>'
          '<stop offset=".6" stop-color="#ff2e88" stop-opacity=".05"/>'
          '<stop offset="1" stop-color="#12101f" stop-opacity="0"/></radialGradient></defs>',
        f'<rect x="1" y="1" width="{W}" height="{H}" fill="url(#lamp)"/>',
        halftone(tx + 330, 20, 200, "htm", .16),
        photo,
    ]
    if p["caption"]:
        cxp = 18 if left else W - 18
        inner.append(f'<text x="{cxp}" y="{H - 18}" class="mono" font-size="11" fill="{PAPER}" opacity=".6" '
                     f'text-anchor="{"start" if left else "end"}">{p["caption"]}</text>')
    inner += [
        f'<text x="{tx}" y="78" class="mono" font-size="13.5" fill="{DIM}">~/hasishinfant <tspan class="blink" fill="{CYAN}">▌</tspan></text>',
        glitch(tx, 140, "HASISH INFANT", 54, length=360),
        f'<text x="{tx + 2}" y="180" font-size="19" font-weight="600" fill="{PAPER}">Full-stack AI builder</text>',
        f'<text x="{tx + 2}" y="208" font-size="14" fill="{MUTED}">I take AI apps from the interface, through the</text>',
        f'<text x="{tx + 2}" y="228" font-size="14" fill="{MUTED}">model calls, to a live deploy, and then demo them.</text>',
        f'<text x="{tx + 2}" y="266" font-size="12.5" fill="{DIM}">Bengaluru · B.Tech CSE, Alliance University · Class of 2028</text>',
    ]
    return svg(W + 7, H + 7, "\n".join(inner), "Hasish Infant, full-stack AI builder, Bengaluru, class of 2028.")


def main(which=os.environ.get("HERO_PHOTO", "portrait"), out="assets/hero.svg"):
    path = os.path.join(ROOT, out)
    with open(path, "w", encoding="utf-8") as f:
        f.write(hero(which))
    print(f"{out} written with the {which} photo ({os.path.getsize(path) // 1024} KB)")


if __name__ == "__main__":
    main()
