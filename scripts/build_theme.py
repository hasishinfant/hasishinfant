#!/usr/bin/env python3
"""Static themed art for the profile README: hero banner, section headers and
the toolbox. Run once after changing any text here; the workflow does not need it.

  python scripts/build_theme.py
"""
import os

from theme import (CYAN, DIM, INK, MAG, MUTED, PAPER, PURP, YEL, glitch, glitch_bar, halftone,
                   scribble, speedlines, splat, starburst, sticker, svg, text_w)

ROOT = os.path.join(os.path.dirname(__file__), "..")
W = 840


def hero():
    h = 340
    sc_x, sc_y = 676, 160
    inner = [
        halftone(720, 40, 300, "htm", .45),
        halftone(60, 330, 240, "htc", .35),
        speedlines(sc_x, sc_y, 100, 620, 44),
        splat(520, 36, 13, MAG, seed=4),
        splat(792, 296, 10, CYAN, seed=9),
        f'<text x="40" y="50" class="mono" font-size="14" fill="{DIM}">~/hasishinfant <tspan class="blink" fill="{CYAN}">▌</tspan></text>',
        glitch(40, 138, "HASISH INFANT", 76, length=500),
        scribble(42, 520, 160, MAG, seed=3, width=6),
    ]
    cap, _ = sticker(40, 186, "FULL-STACK AI BUILDER", size=22, fill=YEL, rot=-2.5, pad=14, h=38)
    inner.append(cap)
    inner += [
        f'<text x="40" y="262" font-size="16" font-weight="600" fill="{PAPER}">React · Next.js · Node.js · FastAPI · LLM agents</text>',
        f'<text x="40" y="288" font-size="13.5" fill="{MUTED}">Bengaluru · B.Tech CSE, Alliance University · Class of 2028</text>',
        f'<text x="40" y="312" class="mono" font-size="12.5" fill="{CYAN}">&gt; now learning: Java DSA + system design</text>',
        # starburst: misprinted magenta copy behind a yellow one, wobbling on twos
        f'<g class="wob"><g transform="translate(7,6)">{starburst(sc_x, sc_y, 104, 74, 14, MAG, seed=2)}</g>'
        f'{starburst(sc_x, sc_y, 104, 74, 14, YEL, seed=2)}'
        f'<text x="{sc_x}" y="{sc_y - 4}" class="d" font-size="58" fill="{INK}" text-anchor="middle">2×</text>'
        f'<text x="{sc_x}" y="{sc_y + 20}" class="d" font-size="17" fill="{INK}" text-anchor="middle" textLength="96" lengthAdjust="spacingAndGlyphs">HACKATHON</text>'
        f'<text x="{sc_x}" y="{sc_y + 40}" class="d" font-size="17" fill="{INK}" text-anchor="middle" textLength="70" lengthAdjust="spacingAndGlyphs">WINNER</text></g>',
    ]
    fin, _ = sticker(588, 268, "6× GRAND FINALIST", size=15, fill=CYAN, rot=5, pad=12, cls="bob")
    nv, _ = sticker(590, 16, "NVIDIA 6G DEV PROGRAM", size=12, fill=PAPER, rot=-4, pad=9)
    inner += [fin, nv, glitch_bar(W, h)]
    return svg(W, h, "\n".join(inner), "Hasish Infant, full-stack AI builder. 2x hackathon winner, 6x grand finalist.")


def header(num, title, shadow, pattern):
    h = 84
    tw = text_w(title, 38, display=True)
    tag, tagw = sticker(26, 22, f"#{num:02d}", size=20, fill=shadow, rot=-6, pad=10, h=32)
    inner = [
        halftone(760, 40, 220, pattern, .55),
        tag,
        glitch(26 + tagw + 22, 56, title, 38, length=tw),
        scribble(26 + tagw + 24, 26 + tagw + 24 + tw, 68, shadow, seed=num, width=4, amp=3),
        glitch_bar(W, h, shadow),
    ]
    return svg(W, h, "\n".join(inner), title.title(), shadow=shadow, off=6)


TOOLBOX = [
    ("LANGUAGES", ["TypeScript", "JavaScript", "Python", "Java", "C++"]),
    ("BUILD", ["React", "Next.js", "Vite", "Node.js", "Express", "FastAPI"]),
    ("DATA + CLOUD", ["PostgreSQL", "Prisma", "DynamoDB", "AWS Lambda", "Docker", "Vercel"]),
    ("AI", ["Multi-agent LLMs", "Groq", "Prompt-injection defence", "ML risk scoring"]),
]


def toolbox():
    rows = len(TOOLBOX)
    h = 48 + rows * 50
    fills = [(MAG, INK), (CYAN, INK), (YEL, INK), (PURP, PAPER), (PAPER, INK)]
    rots = [-2, 1.5, -1, 2.5, -1.5, 1]
    inner = [halftone(80, h, 260, "htp", .45), halftone(800, 0, 220, "hty", .35)]
    k = 0
    for r, (label, items) in enumerate(TOOLBOX):
        y = 32 + r * 50
        inner.append(f'<text x="30" y="{y + 22}" class="d" font-size="17" fill="{MUTED}" letter-spacing="1">{label}</text>')
        x = 190
        for it in items:
            f, c = fills[k % len(fills)]
            s, w = sticker(x, y, it.upper(), size=15, fill=f, color=c, rot=rots[k % len(rots)], pad=10,
                           cls="bob" if k % 4 == 0 else "")
            inner.append(s)
            x += w + 14
            k += 1
    inner.append(glitch_bar(W, h, MAG))
    return svg(W, h, "\n".join(inner), "Toolbox: " + "; ".join(f"{l.title()}: {', '.join(i)}" for l, i in TOOLBOX),
               shadow=CYAN, off=6)


def main():
    files = {
        "assets/hero.svg": hero(),
        "assets/toolbox.svg": toolbox(),
        "assets/headers/built.svg": header(1, "WHAT I'VE BUILT", MAG, "htm"),
        "assets/headers/toolbox.svg": header(2, "TOOLBOX", CYAN, "htc"),
        "assets/headers/activity.svg": header(3, "LIVE FROM MY COMMITS", YEL, "hty"),
    }
    for rel, content in files.items():
        path = os.path.join(ROOT, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(content)
    print(f"{len(files)} files written")


if __name__ == "__main__":
    main()
