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

BG, BORDER, NODE = "#0d1117", "#30363d", "#161b22"
TEXT, MUTED, DIM = "#e6edf3", "#8b949e", "#6e7681"
FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
W, H = 560, 500
BOX_W, BOX_H = 150, 52
COL_X = [20, 205, 390]          # left edge of each diagram column
DIAG_TOP, DIAG_BOTTOM = 112, 352

# Each node is (label, sublabel). Edges join (column, row) pairs; an edge from
# a later column back to an earlier one is drawn as a dashed feedback loop.
PROJECTS = [
    dict(
        slug="satya", repo="hasishinfant/satya", accent="#a371f7",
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
        result="PromptWaves by jsmyn.labs",
    ),
    dict(
        slug="travelsphere", repo="hasishinfant/travelsphere", accent="#39c5cf",
        name="TravelSphere", badge="TOP 52 · VOYAGEHACK 3.0",
        tagline=["Trip planning that tells you whether", "a destination is safe right now"],
        cols=[
            [("Open-Meteo", "live weather"), ("GDACS", "global hazards"), ("USGS", "earthquakes")],
            [("Risk service", "FastAPI · ML pipeline"), ("Express API", "auth · journeys · alerts")],
            [("Safety score", "8 measured factors"), ("Trip planner", "routes · hotels")],
        ],
        edges=[((0, 0), (1, 0)), ((0, 1), (1, 0)), ((0, 2), (1, 0)), ((1, 0), (1, 1)),
               ((1, 1), (2, 0)), ((1, 1), (2, 1))],
        stack=["React", "TypeScript", "Express", "FastAPI", "PostgreSQL", "Docker"],
        result="TBO VoyageHack 3.0",
    ),
    dict(
        slug="arohan", repo="hasishinfant/AROHAN", accent="#f0883e",
        name="AROHAN", badge="SMART INDIA HACKATHON 2026",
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
        slug="opportunex", repo="hasishinfant/OpportuneX-ai", accent="#db61a2",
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


def text_w(s, size):
    """Rough rendered width of s; good enough to size chips and badges."""
    return sum(0.68 if c.isupper() or c.isdigit() else 0.55 for c in s) * size


def node_pos(cols):
    pos = {}
    for c, col in enumerate(cols):
        gap = 14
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
    pos = node_pos(p["cols"])
    out = []

    # header
    out.append(f'<rect x="0" y="0" width="{W}" height="5" fill="{a}"/>')
    out.append(f'<text x="24" y="50" font-size="28" font-weight="700" fill="{TEXT}">{escape(p["name"])}</text>')
    bw = text_w(p["badge"], 11) + len(p["badge"]) * 0.6 + (34 if p["badge"] == "LIVE" else 22)
    bx = W - 24 - bw
    live = p["badge"] == "LIVE"
    out.append(f'<rect x="{bx:.0f}" y="28" width="{bw:.0f}" height="24" rx="12" fill="none" stroke="{a}" stroke-opacity=".6"/>')
    if live:
        out.append(f'<circle class="pulse" cx="{bx + 14:.0f}" cy="40" r="4" fill="#3fb950"/>')
        out.append(f'<text x="{bx + 24:.0f}" y="44" font-size="11" font-weight="600" fill="{a}" letter-spacing=".5">LIVE</text>')
    else:
        out.append(f'<text x="{bx + bw / 2:.0f}" y="44" font-size="11" font-weight="600" fill="{a}" text-anchor="middle" letter-spacing=".5">{escape(p["badge"])}</text>')
    for i, line in enumerate(p["tagline"]):
        out.append(f'<text x="24" y="{78 + i * 20}" font-size="15" fill="{MUTED}">{escape(line)}</text>')

    # edges under nodes; a dim base line plus a dashed copy that flows
    out.append(f'<defs><marker id="h-{p["slug"]}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">'
               f'<path d="M0,0 L8,4 L0,8 z" fill="{a}"/></marker></defs>')
    for i, (s, t) in enumerate(p["edges"]):
        d, back = edge_path(s, t, pos)
        dash = ' stroke-dasharray="5 5"' if back else ""
        out.append(f'<path d="{d}" fill="none" stroke="{a}" stroke-opacity=".35" stroke-width="1.5"{dash} marker-end="url(#h-{p["slug"]})"/>')
        out.append(f'<path class="flow" style="animation-delay:-{i * .37:.2f}s" d="{d}" fill="none" stroke="{a}" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 16"/>')

    # nodes
    for (c, r), (x, y) in pos.items():
        label, sub = p["cols"][c][r]
        out.append('<g>'
                   f'<rect x="{x}" y="{y:.0f}" width="{BOX_W}" height="{BOX_H}" rx="9" fill="{NODE}" stroke="{a if c == 1 else BORDER}" stroke-opacity="{.7 if c == 1 else 1}"/>'
                   f'<text x="{x + BOX_W / 2}" y="{y + 22:.0f}" font-size="14" font-weight="600" fill="{TEXT}" text-anchor="middle">{escape(label)}</text>'
                   f'<text x="{x + BOX_W / 2}" y="{y + 40:.0f}" font-size="11.5" fill="{MUTED}" text-anchor="middle">{escape(sub)}</text></g>')

    # stack chips
    x, y = 24, 384
    for name in p["stack"]:
        cw = text_w(name, 12.5) + 20
        if x + cw > W - 24:
            break
        out.append(f'<rect x="{x:.0f}" y="{y}" width="{cw:.0f}" height="26" rx="13" fill="{a}" fill-opacity=".12" stroke="{a}" stroke-opacity=".35"/>'
                   f'<text x="{x + cw / 2:.0f}" y="{y + 17.5}" font-size="12.5" fill="{TEXT}" text-anchor="middle">{escape(name)}</text>')
        x += cw + 8

    # live stats: language bar + footer
    st = stats.get(p["slug"]) if stats else None
    if st and st["langs"]:
        bx, bwid = 24, W - 48
        for name, color, share in st["langs"]:
            seg = bwid * share
            out.append(f'<rect x="{bx:.1f}" y="428" width="{max(seg - 2, 1):.1f}" height="6" rx="3" fill="{color}"/>')
            bx += seg
        legend = " · ".join(f"{n} {s * 100:.0f}%" for n, _, s in st["langs"])
        out.append(f'<text x="24" y="460" font-size="12" fill="{MUTED}">{escape(legend)}</text>')
        out.append(f'<text x="{W - 24}" y="460" font-size="12" fill="{MUTED}" text-anchor="end">{ago(st["pushed"], now)}</text>')
    out.append(f'<text x="24" y="482" font-size="11.5" fill="{DIM}">{escape(p["result"])}</text>')
    out.append(f'<text x="{W - 24}" y="482" font-size="11.5" fill="{DIM}" text-anchor="end">{escape(p["repo"])}</text>')

    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img" aria-label="{escape(p["name"])} architecture">
<style>
  text{{font-family:{FONT}}}
  .flow{{animation:flow 1.6s linear infinite}}
  .pulse{{animation:pulse 1.6s ease-in-out infinite}}
  @keyframes flow{{to{{stroke-dashoffset:-36}}}}
  @keyframes pulse{{50%{{opacity:.25}}}}
  @media (prefers-reduced-motion:reduce){{*{{animation:none!important}}}}
</style>
<clipPath id="c-{p["slug"]}"><rect width="{W}" height="{H}" rx="12"/></clipPath>
<g clip-path="url(#c-{p["slug"]})">
<rect width="{W}" height="{H}" fill="{BG}"/>
{chr(10).join(out)}
</g>
<rect x=".5" y=".5" width="{W - 1}" height="{H - 1}" rx="12" fill="none" stroke="{BORDER}"/>
</svg>'''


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
