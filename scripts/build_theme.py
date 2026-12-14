#!/usr/bin/env python3
"""The README's hero banner. Run after changing any text here; the workflow
does not need it.

  python scripts/build_theme.py
"""
import os

from theme import CYAN, DIM, MUTED, PAPER, glitch, halftone, svg

ROOT = os.path.join(os.path.dirname(__file__), "..")
W = 840


def hero():
    h = 230
    inner = [
        # one warm light source from the right, like a lamp in a dark street
        '<defs><radialGradient id="lamp" cx="1" cy=".15" r=".9">'
        '<stop offset="0" stop-color="#ffb86b" stop-opacity=".22"/>'
        '<stop offset=".5" stop-color="#ff2e88" stop-opacity=".07"/>'
        '<stop offset="1" stop-color="#12101f" stop-opacity="0"/></radialGradient></defs>',
        f'<rect x="1" y="1" width="{W}" height="{h}" fill="url(#lamp)"/>',
        halftone(780, 30, 230, "htm", .22),
        halftone(40, 220, 170, "htc", .14),
        f'<text x="40" y="54" class="mono" font-size="13.5" fill="{DIM}">~/hasishinfant <tspan class="blink" fill="{CYAN}">▌</tspan></text>',
        glitch(40, 126, "HASISH INFANT", 62, length=410),
        f'<text x="42" y="164" font-size="17" fill="{PAPER}">Full-stack AI builder</text>',
        f'<text x="42" y="190" font-size="13.5" fill="{MUTED}">Bengaluru · B.Tech CSE, Alliance University · Class of 2028</text>',
    ]
    return svg(W, h, "\n".join(inner), "Hasish Infant, full-stack AI builder, Bengaluru, class of 2028")


def main():
    path = os.path.join(ROOT, "assets/hero.svg")
    with open(path, "w", encoding="utf-8") as f:
        f.write(hero())
    print("assets/hero.svg written")


if __name__ == "__main__":
    main()
