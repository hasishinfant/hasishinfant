#!/usr/bin/env python3
"""Live profile metrics for github.com/hasishinfant.

Fetches the last year of contributions from the GitHub GraphQL API and draws
four animated SVG cards into metrics/:

  dashboard.svg  stats + a 3D brick calendar whose weeks drop in one by one
  build.svg      monthly brick towers + this month built week by week, with a
                 short summary written from the numbers
  pulse.svg      weekly contributions as a line graph that draws itself
  habits.svg     contributions by weekday + languages across public repos

Standard library only, so the workflow needs no installs.

  python scripts/build_metrics.py --login hasishinfant            # live (needs GH_TOKEN)
  python scripts/build_metrics.py --fixture fixture.json          # offline preview
"""
import argparse
import datetime as dt
import json
import math
import os
import urllib.request
from collections import OrderedDict
from xml.sax.saxutils import escape

# ---------------------------------------------------------------- palette
import theme
import tiny_me

BG, PANEL, BORDER = theme.PANEL, theme.PANEL, theme.LINE
TEXT, MUTED, DIM = theme.PAPER, theme.MUTED, theme.DIM
BLUE = theme.CYAN
# contribution levels, empty -> busiest, in the theme's magenta
GREENS = ["#1d1930", "#4a1f63", "#8a1f7a", "#d1237f", "#ff2e88"]
FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace"
W = 840  # card width; GitHub's README column scales it down cleanly

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
FULL_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

# ---------------------------------------------------------------- data
QUERY = """
query($login:String!, $from:DateTime!, $to:DateTime!, $mfrom:DateTime!) {
  user(login:$login) {
    repositories(ownerAffiliations:OWNER, isFork:false, privacy:PUBLIC, first:100) {
      totalCount
      nodes { languages(first:8, orderBy:{field:SIZE, direction:DESC}) { edges { size node { name color } } } }
    }
    year: contributionsCollection(from:$from, to:$to) {
      contributionCalendar { weeks { contributionDays { date contributionCount } } }
    }
    month: contributionsCollection(from:$mfrom, to:$to) {
      commitContributionsByRepository(maxRepositories:3) { repository { name } contributions { totalCount } }
    }
  }
}"""


def fetch_live(login, token):
    today = dt.datetime.now(dt.timezone.utc).date()
    start = today - dt.timedelta(days=364)  # GitHub caps from..to at one year
    mstart = today.replace(day=1)
    iso = lambda d: f"{d.isoformat()}T00:00:00Z"
    body = json.dumps({"query": QUERY, "variables": {
        "login": login, "from": iso(start), "to": iso(today + dt.timedelta(days=1)), "mfrom": iso(mstart)}}).encode()
    req = urllib.request.Request("https://api.github.com/graphql", data=body, headers={
        "Authorization": f"bearer {token}", "Content-Type": "application/json", "User-Agent": "profile-metrics"})
    with urllib.request.urlopen(req, timeout=30) as r:
        payload = json.load(r)
    if payload.get("errors"):
        raise SystemExit(f"GraphQL error: {payload['errors']}")
    u = payload["data"]["user"]
    counts = {}
    for w in u["year"]["contributionCalendar"]["weeks"]:
        for d in w["contributionDays"]:
            counts[d["date"]] = d["contributionCount"]
    langs = {}
    for repo in u["repositories"]["nodes"]:
        for e in repo["languages"]["edges"]:
            n = e["node"]["name"]
            size, color = langs.get(n, (0, e["node"]["color"] or MUTED))
            langs[n] = (size + e["size"], color)
    top_langs = sorted(([n, s, c] for n, (s, c) in langs.items()), key=lambda x: -x[1])[:6]
    tops = [[r["repository"]["name"], r["contributions"]["totalCount"]]
            for r in u["month"]["commitContributionsByRepository"]]
    return dict(login=login, today=today.isoformat(), counts=counts,
                public_repos=u["repositories"]["totalCount"], month_top_repos=tops,
                languages=top_langs, lang_unit="bytes")


EVENTS_QUERY = """
query($login:String!) { user(login:$login) { contributionsCollection {
  pullRequestContributions(first:100) { nodes { occurredAt pullRequest { number merged mergedAt repository { nameWithOwner } } } }
  issueContributions(first:100) { nodes { occurredAt issue { number closed repository { nameWithOwner } } } }
  pullRequestReviewContributions(first:100) { nodes { occurredAt pullRequest { number repository { nameWithOwner } } } }
} } }"""


def fetch_events(login, token):
    """Merged PRs, closed issues and reviews from the last year, for the city film."""
    body = json.dumps({"query": EVENTS_QUERY, "variables": {"login": login}}).encode()
    req = urllib.request.Request("https://api.github.com/graphql", data=body, headers={
        "Authorization": f"bearer {token}", "Content-Type": "application/json", "User-Agent": "profile-metrics"})
    with urllib.request.urlopen(req, timeout=30) as r:
        c = json.load(r)["data"]["user"]["contributionsCollection"]
    ev = []
    for n in c["pullRequestContributions"]["nodes"]:
        pr = n["pullRequest"]
        if pr["merged"]:
            ev.append(dict(type="pr", date=(pr["mergedAt"] or n["occurredAt"])[:10], number=pr["number"],
                           repo=pr["repository"]["nameWithOwner"]))
    for n in c["issueContributions"]["nodes"]:
        if n["issue"]["closed"]:
            ev.append(dict(type="issue", date=n["occurredAt"][:10], number=n["issue"]["number"],
                           repo=n["issue"]["repository"]["nameWithOwner"]))
    for n in c["pullRequestReviewContributions"]["nodes"]:
        ev.append(dict(type="review", date=n["occurredAt"][:10], number=n["pullRequest"]["number"],
                       repo=n["pullRequest"]["repository"]["nameWithOwner"]))
    return sorted(ev, key=lambda e: e["date"])


def load_fixture(path):
    f = json.load(open(path))
    today = dt.date.fromisoformat(f["today"])
    start = dt.date.fromisoformat(f["start"])
    counts = {}
    d = start
    while d <= today:
        counts[d.isoformat()] = f["nonzero"].get(d.isoformat(), 0)
        d += dt.timedelta(days=1)
    return dict(login=f["login"], today=f["today"], counts=counts, public_repos=f["public_repos"],
                month_top_repos=f["month_top_repos"], languages=f["languages"], lang_unit="repos")


# ---------------------------------------------------------------- analysis
def analyse(data):
    today = dt.date.fromisoformat(data["today"])
    days = sorted((dt.date.fromisoformat(k), v) for k, v in data["counts"].items()
                  if dt.date.fromisoformat(k) <= today)
    days = days[-366:]
    total = sum(v for _, v in days)
    active = [(d, v) for d, v in days if v > 0]

    longest = run = 0
    for _, v in days:
        run = run + 1 if v > 0 else 0
        longest = max(longest, run)
    current = 0
    tail = days[:-1] if days and days[-1][1] == 0 else days  # today may still be empty
    for _, v in reversed(tail):
        if v == 0:
            break
        current += 1

    best_day = max(days, key=lambda x: x[1]) if days else (today, 0)

    # weeks (Sunday-start, like GitHub)
    weeks = OrderedDict()
    for d, v in days:
        wk = d - dt.timedelta(days=(d.weekday() + 1) % 7)
        weeks.setdefault(wk, [None] * 7)[(d.weekday() + 1) % 7] = v

    months = OrderedDict()
    for d, v in days:
        months[(d.year, d.month)] = months.get((d.year, d.month), 0) + v
    months = OrderedDict(list(months.items())[-12:])

    weekday = [0] * 7
    for d, v in days:
        weekday[(d.weekday() + 1) % 7] += v

    # this month, split into calendar weeks
    mstart = today.replace(day=1)
    this_month = [(d, v) for d, v in days if d >= mstart]
    mweeks = OrderedDict()
    for d, v in this_month:
        wk = d - dt.timedelta(days=(d.weekday() + 1) % 7)
        mweeks[wk] = mweeks.get(wk, 0) + v

    return dict(today=today, days=days, total=total, active_days=len(active), longest=longest,
                current=current, best_day=best_day, weeks=weeks, months=months, weekday=weekday,
                this_month=this_month, mweeks=mweeks,
                avg_active=(total / len(active)) if active else 0)


def fmt_day(d):
    return f"{d.day} {MONTHS[d.month - 1]}"


# ---------------------------------------------------------------- svg helpers
CARD_SHADOWS = {"Contributions in 3D": theme.MAG, "Monthly build": theme.CYAN,
                "Contribution pulse": theme.YEL, "Coding habits": theme.PURP}


def card(h, inner, title, subtitle="", extra_css=""):
    shadow = CARD_SHADOWS.get(title, theme.MAG)
    dots = {theme.MAG: "htm", theme.CYAN: "htc", theme.YEL: "hty", theme.PURP: "htp"}[shadow]
    body = (theme.halftone(W - 80, 10, 220, dots, .2)
            + f'<text x="28" y="40" font-size="17" font-weight="600" fill="{TEXT}">{escape(title)}</text>'
            + f'<text x="{W - 34}" y="38" font-size="12" fill="{DIM}" text-anchor="end">{escape(subtitle)}</text>'
            + inner)
    out = theme.svg(W, h, body, title, shadow=shadow, off=6)
    css = """
  .drop{animation:drop .55s steps(6) both}
  .fade{animation:fade .8s steps(6) both}
  .grow{animation:grow .7s steps(7) both;transform-box:fill-box;transform-origin:bottom}
  @keyframes drop{from{transform:translateY(-34px);opacity:0}to{transform:none;opacity:1}}
  @keyframes fade{from{opacity:0}to{opacity:1}}
  @keyframes grow{from{transform:scaleY(0)}to{transform:scaleY(1)}}
""" + extra_css
    return out.replace("<style>", "<style>" + css, 1)


def level(v, peak):
    if v <= 0:
        return 0
    q = v / peak if peak else 0
    return 1 if q < .15 else 2 if q < .35 else 3 if q < .6 else 4


def shade(hex_color, f):
    h = hex_color.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return "#%02x%02x%02x" % tuple(max(0, min(255, int(c * f))) for c in (r, g, b))


def prism(cx, cy, a, b, hgt, color):
    """Isometric brick whose top-centre sits at (cx, cy - hgt)."""
    top = f"{cx},{cy - b - hgt} {cx + a},{cy - hgt} {cx},{cy + b - hgt} {cx - a},{cy - hgt}"
    left = f"{cx - a},{cy - hgt} {cx},{cy + b - hgt} {cx},{cy + b} {cx - a},{cy}"
    right = f"{cx + a},{cy - hgt} {cx},{cy + b - hgt} {cx},{cy + b} {cx + a},{cy}"
    return (f'<polygon points="{left}" fill="{shade(color, .72)}"/>'
            f'<polygon points="{right}" fill="{shade(color, .52)}"/>'
            f'<polygon points="{top}" fill="{color}"/>')


# ---------------------------------------------------------------- cards
def dashboard(s, data):
    h = 400
    peak = max(v for _, v in s["days"]) or 1
    # stats column
    stats = [
        ("Contributions, last 12 months", f"{s['total']:,}"),
        ("Active days", f"{s['active_days']}"),
        ("Longest streak", f"{s['longest']} day{'s' if s['longest'] != 1 else ''}"),
        ("Current streak", f"{s['current']} day{'s' if s['current'] != 1 else ''}"),
        ("Best day", f"{s['best_day'][1]} on {fmt_day(s['best_day'][0])}"),
        ("Per active day", f"{s['avg_active']:.1f} on average"),
        ("Public repositories", f"{data['public_repos']}"),
    ]
    rows = []
    for i, (k, v) in enumerate(stats):
        y = 82 + i * 42
        rows.append(f'<g class="fade" style="animation-delay:{.1 + i * .08:.2f}s">'
                    f'<text x="28" y="{y}" font-size="12" fill="{MUTED}">{escape(k)}</text>'
                    f'<text x="28" y="{y + 19}" font-size="17" font-weight="600" fill="{TEXT}">{escape(v)}</text></g>')

    # isometric calendar
    a, b = 8.6, 4.97  # cos30, sin30 of a ~10px cell
    weeks = list(s["weeks"].items())
    n = len(weeks)
    ox = 300 + 6 * a + 10
    oy = 92
    bricks = []
    for i, (_, wk) in enumerate(weeks):
        cells = []
        for j, v in enumerate(wk):
            if v is None:
                continue
            cx = ox + (i - j) * a
            cy = oy + (i + j) * b
            hgt = 2 + (math.sqrt(v / peak) * 46 if v else 0)
            cells.append(prism(round(cx, 1), round(cy, 1), a, b, round(hgt, 1), GREENS[level(v, peak)] if v else "#1d1930"))
        bricks.append(f'<g class="drop" style="animation-delay:{.25 + i * .035:.3f}s">{"".join(cells)}</g>')

    best_d, best_v = s["best_day"]
    caption = f"One brick per day, oldest week first. Tallest: {fmt_day(best_d)}, {best_v} contributions."
    inner = (
        "".join(rows)
        + f'<line x1="270" y1="64" x2="270" y2="{h - 30}" stroke="{BORDER}"/>'
        + "".join(bricks)
        + f'<text x="300" y="{h - 22}" font-size="12" fill="{MUTED}" class="fade" style="animation-delay:2.2s">{escape(caption)}</text>'
    )
    return card(h, inner, "Contributions in 3D", f"@{data['login']} · updated {s['today'].isoformat()}")


def build(s, data):
    h = 430
    months = list(s["months"].items())
    per = max(1, math.ceil(max(v for _, v in months) / 14))  # keep the tallest tower ≤ 14 bricks
    bw, bh, gap = 34, 11, 2
    x0, base = 40, 250
    towers = []
    geo = []
    t = 0.2
    for i, ((y, m), v) in enumerate(months):
        x = x0 + i * 47
        nb = math.ceil(v / per) if v else 0
        is_now = (y, m) == (s["today"].year, s["today"].month)
        col = GREENS[4] if is_now else GREENS[3]
        bricks = []
        for k in range(nb):
            by = base - (k + 1) * (bh + gap)
            bricks.append(f'<g class="drop" style="animation-delay:{t + k * .05:.2f}s">'
                          f'<rect x="{x}" y="{by}" width="{bw}" height="{bh}" rx="2" fill="{col}"/>'
                          f'<rect x="{x}" y="{by}" width="{bw}" height="2.5" rx="1" fill="#ffffff" opacity=".18"/></g>')
        t += .08 + nb * .02
        roof = base - nb * (bh + gap)
        geo.append((x + bw / 2, roof, nb))
        label_y = roof - 8 - (tiny_me.SPRITE_H + 4 if is_now else 0)
        towers.append("".join(bricks)
                      + f'<text x="{x + bw / 2}" y="{label_y}" font-size="11.5" fill="{TEXT if v else DIM}" text-anchor="middle" class="fade" style="animation-delay:{t:.2f}s">{v}</text>'
                      + f'<text x="{x + bw / 2}" y="{base + 18}" font-size="11.5" fill="{TEXT if is_now else MUTED}" text-anchor="middle" font-weight="{600 if is_now else 400}">{MONTHS[m - 1]}</text>')
    legend = f'<text x="40" y="{base + 42}" font-size="11.5" fill="{DIM}">1 brick = {per} contribution{"s" if per > 1 else ""}</text>'

    # this month, week by week
    mx = 640
    mweeks = list(s["mweeks"].items())
    mper = max(1, math.ceil(max([v for _, v in mweeks] + [1]) / 14))
    week_towers = []
    for i, (wk, v) in enumerate(mweeks):
        x = mx + i * 38
        nb = math.ceil(v / mper) if v else 0
        for k in range(nb):
            by = base - (k + 1) * (bh + gap)
            week_towers.append(f'<g class="drop" style="animation-delay:{t + .3 + i * .25 + k * .06:.2f}s">'
                               f'<rect x="{x}" y="{by}" width="28" height="{bh}" rx="2" fill="{GREENS[4]}"/></g>')
        week_towers.append(f'<text x="{x + 14}" y="{base - nb * (bh + gap) - 8}" font-size="11.5" fill="{TEXT}" text-anchor="middle" class="fade" style="animation-delay:{t + .5 + i * .25:.2f}s">{v}</text>'
                           f'<text x="{x + 14}" y="{base + 18}" font-size="11" fill="{MUTED}" text-anchor="middle">W{i + 1}</text>')
    mname = MONTHS[s["today"].month - 1]
    week_head = (f'<line x1="616" y1="70" x2="616" y2="{base + 20}" stroke="{BORDER}"/>'
                 f'<text x="{mx}" y="74" font-size="12.5" font-weight="600" fill="{TEXT}">{mname}, week by week</text>')

    # the written summary
    mtotal = sum(v for _, v in s["this_month"])
    mactive = sum(1 for _, v in s["this_month"] if v)
    lines = []
    lines.append(f"{mname} so far: {mtotal} contribution{'s' if mtotal != 1 else ''} across {mactive} active day{'s' if mactive != 1 else ''}.")
    if mweeks:
        bw_start, bw_v = max(mweeks, key=lambda x: x[1])
        bw_end = bw_start + dt.timedelta(days=6)
        if bw_v:
            a_, b_ = max(bw_start, s['today'].replace(day=1)), min(bw_end, s['today'])
            rng = f"{a_.day}–{b_.day} {MONTHS[b_.month - 1]}" if a_.month == b_.month else f"{fmt_day(a_)}–{fmt_day(b_)}"
            lines.append(f"Biggest week: {rng}, {bw_v} contributions.")
    tops = [r for r in data.get("month_top_repos", []) if r[1] > 0]
    if tops:
        named = ", ".join(f"{n} ({c})" for n, c in tops[:2])
        lines.append(f"Most commits this month went to {named}.")
    prev = [v for (y, m), v in months[-13:-1]]
    if len(months) >= 2 and months[-2][1]:
        last = months[-2][1]
        if mtotal >= last:
            lines.append(f"Already past last month's {last}.")
        else:
            lines.append(f"{last - mtotal} more to match last month's {last}.")
    summary = "".join(
        f'<text x="40" y="{base + 78 + i * 22}" font-size="14" fill="{TEXT if i == 0 else MUTED}" class="fade" style="animation-delay:{t + 1.1 + i * .35:.2f}s">{escape(l)}</text>'
        for i, l in enumerate(lines))
    me, _ = tiny_me.layer(geo, base, begin=round(t + .4, 1))
    return card(h, "".join(towers) + legend + week_head + "".join(week_towers) + summary + me,
                "Monthly build", "every brick is real work, rebuilt every 6 hours")


def smooth_path(pts, floor=None):
    if len(pts) < 2:
        return ""
    d = [f"M{pts[0][0]:.1f},{pts[0][1]:.1f}"]
    for i in range(len(pts) - 1):
        p0 = pts[i - 1] if i else pts[i]
        p1, p2 = pts[i], pts[i + 1]
        p3 = pts[i + 2] if i + 2 < len(pts) else p2
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        if floor is not None:  # a week can't go below zero, so neither may the curve
            lo = max(p1[1], p2[1])
            c1 = (c1[0], min(c1[1], lo if p1[1] == floor or p2[1] == floor else floor))
            c2 = (c2[0], min(c2[1], lo if p1[1] == floor or p2[1] == floor else floor))
        d.append(f"C{c1[0]:.1f},{c1[1]:.1f} {c2[0]:.1f},{c2[1]:.1f} {p2[0]:.1f},{p2[1]:.1f}")
    return "".join(d)


def pulse(s, data):
    h = 300
    weeks = [(wk, sum(v for v in vals if v)) for wk, vals in s["weeks"].items()]
    peak = max(v for _, v in weeks) or 1
    x0, x1, y0, y1 = 52, W - 32, 70, 238
    step = (x1 - x0) / max(1, len(weeks) - 1)
    pts = [(x0 + i * step, y1 - v / peak * (y1 - y0)) for i, (_, v) in enumerate(weeks)]
    line = smooth_path(pts, floor=y1)
    area = line + f"L{pts[-1][0]:.1f},{y1}L{pts[0][0]:.1f},{y1}Z"
    grid = "".join(
        f'<line x1="{x0}" y1="{y1 - f * (y1 - y0):.1f}" x2="{x1}" y2="{y1 - f * (y1 - y0):.1f}" stroke="#1d1930"/>'
        f'<text x="{x0 - 10}" y="{y1 - f * (y1 - y0) + 4:.1f}" font-size="11" fill="{DIM}" text-anchor="end">{round(peak * f)}</text>'
        for f in (0, .5, 1))
    labels, seen = [], set()
    for i, (wk, _) in enumerate(weeks):
        if wk.day <= 7 and (wk.year, wk.month) not in seen:
            seen.add((wk.year, wk.month))
            labels.append(f'<text x="{x0 + i * step:.1f}" y="{y1 + 20}" font-size="11" fill="{MUTED}">{MONTHS[wk.month - 1]}</text>')
    pi = max(range(len(weeks)), key=lambda i: weeks[i][1])
    px, py = pts[pi]
    pwk = weeks[pi][0]
    note_x = min(max(px, x0 + 120), x1 - 120)
    peak_note = (f'<g class="fade" style="animation-delay:2.4s"><circle cx="{px:.1f}" cy="{py:.1f}" r="4.5" fill="{GREENS[4]}"/>'
                 f'<text x="{note_x:.1f}" y="{py - 12:.1f}" font-size="12" fill="{TEXT}" text-anchor="middle">peak week of {fmt_day(pwk)}: {weeks[pi][1]}</text></g>')
    nx, ny = pts[-1]
    now_dot = (f'<circle cx="{nx:.1f}" cy="{ny:.1f}" r="4" fill="{BLUE}" class="fade" style="animation-delay:2.4s"/>'
               f'<circle cx="{nx:.1f}" cy="{ny:.1f}" r="4" fill="none" stroke="{BLUE}" class="ping"/>')
    css = (".draw{stroke-dasharray:1;stroke-dashoffset:1;animation:draw 2.4s ease-in-out .2s forwards}"
           "@keyframes draw{to{stroke-dashoffset:0}}"
           ".ping{transform-box:fill-box;transform-origin:center;animation:ping 1.8s ease-out 2.6s infinite}"
           "@keyframes ping{0%{transform:scale(1);opacity:.9}100%{transform:scale(3.2);opacity:0}}")
    inner = (f'<defs><linearGradient id="ar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{GREENS[4]}" stop-opacity=".35"/>'
             f'<stop offset="1" stop-color="{GREENS[4]}" stop-opacity="0"/></linearGradient></defs>'
             + grid + "".join(labels)
             + f'<path d="{area}" fill="url(#ar)" class="fade" style="animation-delay:1.6s"/>'
             + f'<path d="{line}" fill="none" stroke="{GREENS[4]}" stroke-width="2.4" stroke-linejoin="round" pathLength="1" class="draw"/>'
             + peak_note + now_dot
             + f'<text x="{x0}" y="{h - 16}" font-size="12" fill="{MUTED}">Contributions per week over the last 12 months. The cyan dot is this week.</text>')
    return card(h, inner, "Contribution pulse", f"{s['total']:,} in 12 months", css)


def habits(s, data):
    h = 270
    wd = s["weekday"]
    peak = max(wd) or 1
    bars = []
    for i, v in enumerate(wd):
        x = 40 + i * 50
        bh_ = v / peak * 120
        bars.append(f'<rect x="{x}" y="{200 - bh_:.1f}" width="30" height="{bh_:.1f}" rx="3" fill="{GREENS[4] if v == peak else GREENS[2]}" class="grow" style="animation-delay:{.2 + i * .08:.2f}s"/>'
                    f'<text x="{x + 15}" y="{194 - bh_:.1f}" font-size="11.5" fill="{TEXT}" text-anchor="middle" class="fade" style="animation-delay:{.6 + i * .08:.2f}s">{v}</text>'
                    f'<text x="{x + 15}" y="220" font-size="11.5" fill="{MUTED}" text-anchor="middle">{DAYS[i]}</text>')
    best = FULL_DAYS[wd.index(peak)]
    weekend = wd[0] + wd[6]
    share = round(100 * weekend / sum(wd)) if sum(wd) else 0
    note = f"Most work lands on {best}s. Weekends carry {share}% of it."

    langs = data.get("languages", [])
    tot = sum(l[1] for l in langs) or 1
    lx, lw, ly = 430, 380, 92
    segs, legend, x = [], [], lx
    for i, (name, size, color) in enumerate(langs):
        w_ = size / tot * lw
        segs.append(f'<rect x="{x:.1f}" y="{ly}" width="{max(w_ - 2, 1):.1f}" height="12" rx="2" fill="{color}" class="fade" style="animation-delay:{.3 + i * .1:.2f}s"/>')
        x += w_
        col, row = i % 2, i // 2
        legend.append(f'<circle cx="{lx + 6 + col * 190}" cy="{ly + 42 + row * 26}" r="5" fill="{color}"/>'
                      f'<text x="{lx + 18 + col * 190}" y="{ly + 46 + row * 26}" font-size="13" fill="{TEXT}">{escape(name)}'
                      f'<tspan fill="{MUTED}"> {round(100 * size / tot)}%</tspan></text>')
    unit = "share of code in public repos" if data.get("lang_unit") == "bytes" else "share of public repos"
    inner = ("".join(bars)
             + f'<text x="40" y="246" font-size="12" fill="{MUTED}">{escape(note)}</text>'
             + f'<line x1="400" y1="64" x2="400" y2="236" stroke="{BORDER}"/>'
             + f'<text x="{lx}" y="74" font-size="12.5" font-weight="600" fill="{TEXT}">Languages <tspan font-weight="400" fill="{MUTED}">· {unit}</tspan></text>'
             + "".join(segs) + "".join(legend))
    return card(h, inner, "Coding habits", "by weekday, last 12 months")


def write_now(path, s, data):
    """Rewrite the README's 'Now' line from this month's real activity."""
    start, end = "<!--now:start-->", "<!--now:end-->"
    text = open(path, encoding="utf-8").read()
    if start not in text or end not in text:
        return
    month = MONTHS[s["today"].month - 1]
    total = sum(v for _, v in s["this_month"])
    days = sum(1 for _, v in s["this_month"] if v)
    tops = [r for r in data.get("month_top_repos", []) if r[1] > 0][:2]
    line = f"{month} so far: **{total} contributions** across {days} active day{'s' if days != 1 else ''}"
    if tops:
        named = " and ".join(f"[{n}](https://github.com/{data['login']}/{n}) ({c} commits)" for n, c in tops)
        line += f", mostly {named}"
    line += "."
    a, b = text.index(start) + len(start), text.index(end)
    new = text[:a] + "\n" + line + "\n" + text[b:]
    if new != text:
        open(path, "w", encoding="utf-8").write(new)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--login", default="hasishinfant")
    ap.add_argument("--fixture")
    ap.add_argument("--out", default="metrics")
    ap.add_argument("--days-json", help="also write the last year's daily counts here, for the city film")
    ap.add_argument("--readme", help="README to refresh between <!--now:start--> and <!--now:end-->")
    args = ap.parse_args()
    if args.fixture:
        data = load_fixture(args.fixture)
    else:
        token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
        if not token:
            raise SystemExit("Set GH_TOKEN")
        data = fetch_live(args.login, token)
    s = analyse(data)
    os.makedirs(args.out, exist_ok=True)
    for name, fn in (("dashboard", dashboard), ("build", build), ("pulse", pulse), ("habits", habits)):
        with open(os.path.join(args.out, f"{name}.svg"), "w") as f:
            f.write(fn(s, data))
    if args.days_json:
        with open(args.days_json, "w") as f:
            events = fetch_events(args.login, token) if not args.fixture else []
            json.dump({"login": data["login"], "days": [{"date": d.isoformat(), "c": v} for d, v in s["days"]],
                       "events": events}, f)
    if args.readme and os.path.exists(args.readme):
        write_now(args.readme, s, data)
    print(f"{s['total']} contributions, {s['active_days']} active days -> {args.out}/")


if __name__ == "__main__":
    main()
