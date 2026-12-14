<img src="./assets/hero.svg" width="100%" alt="Hasish Infant, full-stack AI builder">

I'm Hasish, a full-stack AI builder. I take AI apps from the interface through the model calls to a live deploy, and I care most about the moment they have to work for a real person: a fisherman deciding whether to go out, a dispatcher rerouting a truck through the hills, a first-time investor holding a stock tip.

**2× hackathon winner · 6× hackathon grand finalist · NVIDIA 6G Developer Program member**<br>
Co-lead of SIG Web App & UI/UX at Alliance University · I run TechFirst, my own tech community

<br>

## Live from my commits

<img src="./metrics/dashboard.svg" width="100%" alt="Contribution stats and a 3D brick calendar of the last 12 months">
<img src="./metrics/build.svg" width="100%" alt="Contributions per month as brick towers, this month week by week, and a written summary">
<img src="./metrics/pulse.svg" width="100%" alt="Weekly contributions over the last 12 months as a line graph">
<img src="./metrics/habits.svg" width="100%" alt="Contributions by weekday and languages across public repositories">

<sub>Every number above is redrawn from my GitHub activity every 6 hours by <a href="./.github/workflows/metrics.yml">a workflow in this repo</a>.</sub>

<br>

## What I've built

### Satya
**An AI research desk for Indian stocks that cites every claim and can't be talked into a fake story.**

**Why I built it.** Retail investors in India get their tips from Telegram and WhatsApp: hype, often coordinated, rarely sourced. Plain AI tools make it worse. They repeat rumours, invent numbers and obey instructions hidden inside PDFs.

**What it changes.** A team of AI agents researches the stock, but every argument has to cite a source with a verbatim quote, and code checks that the quote and every number really appear in it. A fraud rumour stays out until an official source or two established outlets confirm it. Hidden instructions in documents, whether look-alike letters, base64, or Hindi and Tamil text, are quarantined before any model reads them. Each forecast shows its own track record and says plainly when that record is a coin flip.

**Where it stands.** Built for PromptWaves by jsmyn.labs. Live, with paper trading only.
[Code](https://github.com/hasishinfant/satya) · [Live app](https://satya-sage.vercel.app/)

### TravelSphere
**Trip planning that tells you whether a destination is safe right now.**

**Why I built it.** Travel apps show prices and photos. None of them tell you that a flood warning went up at your destination this morning.

**What it changes.** Every destination gets a live safety score from eight measured factors: weather, active hazards, distance to hazards, route exposure, time of travel, hazard history, population exposure and how reliable the data is. The data comes live from Open-Meteo, GDACS and USGS. Each planned journey is assessed on its route, timing, activity and access to emergency care, and hotels can be searched and booked in the same place. It runs on a React and TypeScript app, an Express API and a Python risk service with its own ML pipeline.

**Result.** Top 52 nationally at TBO VoyageHack 3.0.
[Code](https://github.com/hasishinfant/travelsphere) · [Live app](https://hasishinfant.github.io/travelsphere/)

### AROHAN
**Logistics that reroutes before the road closes, built for India's North East.**

**Why I built it.** Freight across the eight North Eastern states depends on a few highways like NH-6, cut through hills where one cloudburst or landslide can isolate a district. Today, logistics there reacts after the road is already blocked.

**What it changes.** AROHAN reads rainfall data from IMD, road geometry from OpenStreetMap, slope from SRTM elevation models and fire anomalies from NASA's FIRMS satellites. It scores the risk on each route and compares the main highway with a bypass. When disruption looks likely, it puts an action card in front of a dispatcher. Once the dispatcher approves, the reroute reaches the driver's console, and the driver's report from the ground confirms the blockage and updates the network for every other vehicle. Operators work in a command centre; drivers get a simple field console in English and Assamese.

**Result.** Built for Smart India Hackathon 2026 on problem SIH26002 from the Ministry of Development of North Eastern Region, as team Navi Yantriks.
[Code](https://github.com/hasishinfant/AROHAN)

### OceanRaksha AI
**Go, caution or avoid: a sea-safety call for fishermen, in their own language.**

**Why I built it.** Before a fisherman goes out, he needs the weather and the water quality together, explained in his language. That data already exists, scattered across government sensors and weather services.

**What it changes.** OceanRaksha combines live weather from OpenWeatherMap with CPCB water-quality readings: dissolved oxygen, turbidity, pH and BOD. Claude turns them into one clear advisory, GO, CAUTION or AVOID, in English, Hindi, Kannada or Tamil, with voice alerts. A 30-day pollution-spread simulation for the Karnataka coast and a 90-day risk forecast sit alongside.

**Result.** Built with Team Momentum.
[Code](https://github.com/AdvayaBGSCET/team-momentum)

### AssetFlow
**An asset management system you watch instead of read.**

**Why I built it.** Ask almost any mid-sized company where laptop AF-0114 is right now and who has had it. You get a shrug, a phone call or three spreadsheets that disagree.

**What it changes.** AssetFlow draws the whole organisation as a live digital twin. Departments branch into floors and floors into assets, each lit by its status. Every asset keeps its own event history of allocations, returns, repairs and transfers, so a breakdown can be traced instead of guessed. One health score rolls up utilisation, idle rate, transfer efficiency and maintenance delay. Underneath, the ERP blocks double allocation and overlapping bookings and routes approvals by role.

**Result.** Built for the Odoo Hackathon.
[Code](https://github.com/hasishinfant/Assestflow) · [Live app](https://assetflow-client-seven.vercel.app/)

<br>

## Right now

I'm putting most of my time into fundamentals: data structures and algorithms in Java, system design and core Java. I keep shipping apps in JavaScript and TypeScript alongside. I'm also learning to design REST APIs, not just call them, and getting started with cloud services on Vercel and AWS.

| Area | What I use |
| --- | --- |
| **Languages** | JavaScript, TypeScript, Java, C++, Python |
| **Frontend** | React, Next.js |
| **Backend** | Node.js |
| **APIs** | Comfortable consuming REST APIs; learning to design them |
| **Cloud** | Vercel, AWS (learning) |

<br>

[LinkedIn](https://www.linkedin.com/in/hasish-infant) · [X](https://x.com/fanta_optimus)
