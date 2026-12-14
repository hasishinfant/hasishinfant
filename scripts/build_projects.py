#!/usr/bin/env python3
"""Project cards for github.com/hasishinfant.

Draws one animated SVG card per featured project into projects/: the
architecture as a flow diagram with data moving along its edges, the stack,
and live repo stats (languages, last update) from the GitHub API.
The README shows the four cards as a 2x2 grid.

Standard library only, so the workflow needs no installs.

  python scripts/build_projects.py                 # live stats (needs GH_TOKEN)
  python scripts/build_projects.py --offline       # diagrams only, no stats
"""
import argparse
import datetime as dt
import json
import os
import urllib.request
from xml.sax.saxutils import escape

from theme import CYAN, DIM, INK, LINE, MAG, MUTED, PANEL2, PAPER, PURP, YEL, halftone, svg, text_w

W, H = 560, 500
OFF = 7                          # comic shadow offset; the panel's right edge is W - OFF
BOX_W, BOX_H = 150, 52
COL_X = [20, 205, 390]          # left edge of each diagram column
DIAG_TOP, DIAG_BOTTOM = 120, 360

# Each node is (label, sublabel). Edges join (column, row) pairs; an edge from
# a later column back to an earlier one is drawn as a dashed feedback loop.
PROJECTS = [
    dict(
        slug="satya", repo="hasishinfant/satya", accent=MAG, dots="htm",
        name="Satya", badge="LIVE",
        tagline=["AI research desk for Indian stocks that", "cites every claim and can't be fooled"],
        cols=[
            [("Market data", "Yahoo Finance"), ("Filings · PDFs", "user documents"), ("News", "established outlets")],
            [("Quarantine", "prompt-injection guard"), ("Bull · Bear · Skeptic", "debating agents")],
            [("Judge", "quotes checked in code"), ("Cited memo", "calibrated forecast")],
        ],
        edges=[((0, 0), (1, 1)), ((0, 1), (1, 0)), ((0, 2), (1, 0)), ((1, 0), (1, 1)),
               ((1, 1), (2, 0)), ((2, 0), (2, 1))],
        stack=["React", "FastAPI", "pandas", "Groq LLMs", "Vercel"],
        result="4th place · PromptWaves by jsmyn.labs",
    ),
    dict(
        slug="travelsphere", repo="hasishinfant/travelsphere", accent=CYAN, dots="htc",
        name="TravelSphere", badge="LIVE",
        tagline=["Trip planning that tells you whether", "a destination is safe right now"],
        cols=[
            [("Open-Meteo", "live weather"), ("GDACS", "global hazards"), ("USGS", "earthquakes")],
            [("Risk service", "FastAPI · ML pipeline"), ("Express API", "auth · journeys · alerts")],
            [("Safety score", "8 measured factors"), ("Trip planner", "routes · hotels")],
        ],
        edges=[((0, 0), (1, 0)), ((0, 1), (1, 0)), ((0, 2), (1, 0)), ((1, 0), (1, 1)),
               ((1, 1), (2, 0)), ((1, 1), (2, 1))],
        stack=["React", "TypeScript", "Express", "FastAPI", "PostgreSQL", "Docker"],
        result="Top 52 nationally · TBO VoyageHack 3.0",
    ),
    dict(
        slug="arohan", repo="hasishinfant/AROHAN", accent=YEL, dots="hty",
        name="AROHAN", badge="SIH 2026",
        tagline=["Logistics that reroutes before the road", "closes, built for India's North East"],
        cols=[
            [("IMD", "rainfall"), ("OpenStreetMap", "road geometry"), ("SRTM", "slope"), ("NASA FIRMS", "fire anomalies")],
            [("Action card", "dispatcher approves"), ("Route risk engine", "FastAPI · SQLAlchemy")],
            [("Driver console", "English · Assamese"), ("Ground report", "confirms the blockage")],
        ],
        edges=[((0, 0), (1, 1)), ((0, 1), (1, 1)), ((0, 2), (1, 1)), ((0, 3), (1, 1)),
               ((1, 1), (1, 0)), ((1, 0), (2, 0)), ((2, 0), (2, 1)), ((2, 1), (1, 1))],
        stack=["TypeScript", "FastAPI", "SQLAlchemy", "Pydantic", "OSM"],
        result="Problem SIH26002 · team Navi Yantriks",
    ),
    dict(
        slug="opportunex", repo="hasishinfant/OpportuneX-ai", accent=PURP, dots="htp",
        name="OpportuneX", badge="LIVE",
        tagline=["AI career copilot that matches your skills", "to hackathons and internships"],
        cols=[
            [("Resume", "skills extracted"), ("Opportunities", "hackathons · internships")],
            [("API Gateway", "REST endpoints"), ("AWS Lambda", "match · gap analysis"), ("DynamoDB", "opportunity store")],
            [("Ranked matches", "with the reasons"), ("Learning path", "fills skill gaps"), ("Proposal draft", "per opportunity")],
        ],
        edges=[((0, 0), (1, 0)), ((0, 1), (1, 0)), ((1, 0), (1, 1)), ((1, 2), (1, 1)),
               ((1, 1), (2, 0)), ((1, 1), (2, 1)), ((1, 1), (2, 2))],
        stack=["React 19", "Vite", "Tailwind", "AWS Lambda", "DynamoDB"],
        result="Serverless on AWS",
    ),
]

QUERY_PART = """%s: repository(owner:"%s", name:"%s") {
  pushedAt
  languages(first:3, orderBy:{field:SIZE, direction:DESC}) { totalSize edges { size node { name color } } }
}"""


def fetch_stats(token):
    parts = [QUERY_PART % (f"r{i}", *p["repo"].split("/")) for i, p in enumerate(PROJECTS)]
    body = json.dumps({"query": "{" + "\n".join(parts) + "}"}).encode()
    req = urllib.request.Request("https://api.github.com/graphql", data=body, headers={
        "Authorization": f"bearer {token}", "Content-Type": "application/json", "User-Agent": "profile-projects"})
    with urllib.request.urlopen(req, timeout=30) as r:
        payload = json.load(r)
    if payload.get("errors"):
        raise SystemExit(f"GraphQL error: {payload['errors']}")
    out = {}
    for i, p in enumerate(PROJECTS):
        r = payload["data"][f"r{i}"]
        total = r["languages"]["totalSize"] or 1
        out[p["slug"]] = dict(
            pushed=dt.datetime.fromisoformat(r["pushedAt"].replace("Z", "+00:00")),
            langs=[(e["node"]["name"], e["node"]["color"] or MUTED, e["size"] / total)
                   for e in r["languages"]["edges"]])
    return out


def ago(when, now):
    days = (now - when).days
    if days <= 0:
        return "updated today"
    if days == 1:
        return "updated yesterday"
    if days < 14:
        return f"updated {days} days ago"
    if days < 60:
        return f"updated {days // 7} weeks ago"
    return f"updated {days // 30} months ago"


def node_pos(cols):
    pos = {}
    for c, col in enumerate(cols):
        gap = 10 if len(col) > 3 else 14
        total = len(col) * BOX_H + (len(col) - 1) * gap
        y0 = DIAG_TOP + (DIAG_BOTTOM - DIAG_TOP - total) / 2
        for r in range(len(col)):
            pos[(c, r)] = (COL_X[c], y0 + r * (BOX_H + gap))
    return pos


def edge_path(a, b, pos):
    (ax, ay), (bx, by) = pos[a], pos[b]
    if a[0] < b[0]:                               # forward: right side -> left side
        x1, y1, x2, y2 = ax + BOX_W, ay + BOX_H / 2, bx - 4, by + BOX_H / 2
        mx = (x1 + x2) / 2
        return f"M{x1:.0f},{y1:.0f} C{mx:.0f},{y1:.0f} {mx:.0f},{y2:.0f} {x2:.0f},{y2:.0f}", False
    if a[0] == b[0]:                              # same column: straight up or down
        x = ax + BOX_W / 2
        if by > ay:
            return f"M{x:.0f},{ay + BOX_H:.0f} L{x:.0f},{by - 4:.0f}", False
        return f"M{x:.0f},{ay:.0f} L{x:.0f},{by + BOX_H + 4:.0f}", False
    # backward: loop underneath, bottom of a -> bottom of b
    x1, y1 = ax + BOX_W / 2, ay + BOX_H
    x2, y2 = bx + BOX_W / 2, by + BOX_H + 4
    low = max(y1, y2) + 34
    return f"M{x1:.0f},{y1:.0f} C{x1:.0f},{low:.0f} {x2:.0f},{low:.0f} {x2:.0f},{y2:.0f}", True


def card(p, stats, now):
    a = p["accent"]
    right = W - OFF - 24
    pos = node_pos(p["cols"])
    out = [halftone(500, 20, 230, p["dots"], .2)]

    # header: name, a quiet status label, tagline
    out.append(f'<text x="24" y="54" font-size="27" font-weight="700" fill="{PAPER}">{escape(p["name"])}</text>')
    live = p["badge"] == "LIVE"
    label = p["badge"]
    bw = text_w(label, 11) + len(label) * .6 + (30 if live else 20)
    bx = right - bw
    out.append(f'<rect x="{bx:.0f}" y="33" width="{bw:.0f}" height="22" rx="11" fill="none" stroke="{a}" stroke-opacity=".7"/>')
    if live:
        out.append(f'<circle class="pulse" cx="{bx + 13:.0f}" cy="44" r="3.5" fill="#3fb950"/>')
        out.append(f'<text x="{bx + 22:.0f}" y="48" font-size="11" font-weight="600" fill="{a}" letter-spacing=".6">{label}</text>')
    else:
        out.append(f'<text x="{bx + bw / 2:.0f}" y="48" font-size="11" font-weight="600" fill="{a}" text-anchor="middle" letter-spacing=".6">{escape(label)}</text>')
    for i, line in enumerate(p["tagline"]):
        out.append(f'<text x="24" y="{84 + i * 19}" font-size="14.5" fill="{MUTED}">{escape(line)}</text>')

    # edges under nodes: a dim base line plus a dashed copy that flows
    out.append(f'<defs><marker id="h" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">'
               f'<path d="M0,0 L8,4 L0,8 z" fill="{a}"/></marker></defs>')
    for i, (s, t) in enumerate(p["edges"]):
        d, back = edge_path(s, t, pos)
        dash = ' stroke-dasharray="5 5"' if back else ""
        out.append(f'<path d="{d}" fill="none" stroke="{a}" stroke-opacity=".4" stroke-width="1.8"{dash} marker-end="url(#h)"/>')
        out.append(f'<path class="flow" style="animation-delay:-{i * .37:.2f}s" d="{d}" fill="none" stroke="{a}" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="2 16"/>')

    # nodes: the core column gets the hard accent shadow
    for (c, r), (x, y) in pos.items():
        label, sub = p["cols"][c][r]
        core = c == 1
        shadow = f'<rect x="{x + 4}" y="{y + 4:.0f}" width="{BOX_W}" height="{BOX_H}" rx="3" fill="{a}"/>' if core else ""
        out.append(f'<g>{shadow}'
                   f'<rect x="{x}" y="{y:.0f}" width="{BOX_W}" height="{BOX_H}" rx="3" fill="{PANEL2}" stroke="{PAPER if core else LINE}" stroke-width="1.6"/>'
                   f'<text x="{x + BOX_W / 2}" y="{y + 22:.0f}" font-size="14" font-weight="700" fill="{PAPER}" text-anchor="middle">{escape(label)}</text>'
                   f'<text x="{x + BOX_W / 2}" y="{y + 40:.0f}" font-size="11.5" fill="{MUTED}" text-anchor="middle">{escape(sub)}</text></g>')

    # stack as plain chips
    x, y = 24, 384
    for item in p["stack"]:
        w = text_w(item, 12.5) + 20
        if x + w > right:
            break
        out.append(f'<rect x="{x:.0f}" y="{y}" width="{w:.0f}" height="25" rx="4" fill="{a}" fill-opacity=".1" stroke="{a}" stroke-opacity=".45"/>'
                   f'<text x="{x + w / 2:.0f}" y="{y + 17}" font-size="12.5" fill="{PAPER}" text-anchor="middle">{escape(item)}</text>')
        x += w + 8

    # live stats: language bar + footer
    st = stats.get(p["slug"]) if stats else None
    if st and st["langs"]:
        bx, bwid = 24, right - 24
        for lname, color, share in st["langs"]:
            seg = bwid * share
            out.append(f'<rect x="{bx:.1f}" y="428" width="{max(seg - 3, 1):.1f}" height="7" fill="{color}" />')
            bx += seg
        legend = " · ".join(f"{n} {sh * 100:.0f}%" for n, _, sh in st["langs"])
        out.append(f'<text x="24" y="458" font-size="12" fill="{MUTED}">{escape(legend)}</text>')
        out.append(f'<text x="{right}" y="458" font-size="12" fill="{MUTED}" text-anchor="end">{ago(st["pushed"], now)}</text>')
    out.append(f'<text x="24" y="478" font-size="11.5" fill="{DIM}">{escape(p["result"])}</text>')
    out.append(f'<text x="{right}" y="478" font-size="11.5" fill="{DIM}" text-anchor="end">{escape(p["repo"])}</text>')
    return svg(W, H, "\n".join(out), f'{p["name"]} architecture', shadow=a, off=OFF)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="projects")
    ap.add_argument("--offline", action="store_true")
    args = ap.parse_args()
    stats = None
    if not args.offline:
        token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
        if not token:
            raise SystemExit("Set GH_TOKEN, or pass --offline")
        stats = fetch_stats(token)
    now = dt.datetime.now(dt.timezone.utc)
    os.makedirs(args.out, exist_ok=True)
    for p in PROJECTS:
        with open(os.path.join(args.out, f"{p['slug']}.svg"), "w", encoding="utf-8") as f:
            f.write(card(p, stats, now))
    print(f"{len(PROJECTS)} project cards -> {args.out}/")


if __name__ == "__main__":
    main()
