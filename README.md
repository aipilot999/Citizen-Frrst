# Citizen-First

A modern Labor Transparency Project scaffold with a Vite + React + TypeScript frontend and a Python backend for labor data processing.

## Overview

This project is built to support a public-facing campaign site for the Labor Transparency Project, including:

- A responsive dark-themed React website with tabbed navigation for:
  - Live H-1B Tracker
  - Corporate Lobbying Wall of Shame
  - Consumer Boycott Action Hub
- A Python data pipeline that downloads DOL FLAG H-1B performance data, aggregates employer filings, and exports JSON for frontend use.

## Project structure

- `index.html` — Vite entry HTML file that loads the React app.
- `package.json` — frontend package dependencies and scripts.
- `vite.config.ts` — Vite configuration for development and production builds.
- `tsconfig.json` — TypeScript configuration for the React app.
- `src/main.tsx` — app entry point.
- `src/App.tsx` — main React application component with user interface and tabbed sections.
- `src/index.css` — global dark theme styles and responsive layout.
- `src/vite-env.d.ts` — Vite environment type declarations.
- `scripts/h1b_data_fetch.py` — Python script for downloading, cleaning, and summarizing DOL FLAG performance data.
- `requirements.txt` — Python dependencies for the backend script.
- `.gitignore` — ignores build artifacts, node_modules, output, and environment files.

## Technologies used

- Frontend: React, TypeScript, Vite
- Styling: modern CSS with variables, grid layout, and responsive design
- Backend: Python, pandas, requests
- Data source: Department of Labor FLAG performance data
- Live CSV integration: the React dashboard fetches the DOL FLAG H-1B CSV directly and summarizes employer filings

## Setup

### Frontend

From the project root:

```powershell
cd Citizen-first/Citizen-First
npm install
npm run dev
```

Open the URL displayed by Vite, usually `http://localhost:5173`.

### Optional: Local proxy for DOL CSV (recommended)

Some government sites (including `dol.gov`) do not allow client-side cross-origin requests. To make the Live DOL CSV integration work in development, run the included proxy server which fetches the CSV server-side and exposes it on `/api/dol-flag`.

Install server dependencies (already included in `package.json`) and run the proxy:

```powershell
cd Citizen-first/Citizen-First
npm install
npm run proxy
```

By default the proxy listens on port `4000` and the frontend is configured to call `/api/dol-flag`. If you run the proxy on a separate host or port, update the frontend fetch URL in `src/App.tsx`.

### Proxy caching

The proxy caches upstream CSV responses in memory for `900` seconds (15 minutes) by default. You can override this value with:

```powershell
$env:PROXY_CACHE_TTL_SECONDS=300
npm run proxy
```

This reduces repeated fetches to DOL/ICE sources during development while still refreshing data frequently.

## Top 100 H-1B Employers

The Live DOL integration now summarizes and displays the top 100 employers by certified H-1B filings in the dashboard. This data is pulled from the DOL FLAG performance CSV (or a local sample fallback when upstream is unavailable).

## OPT (F-1) Data

OPT (F-1) datasets are available from the ICE SEVP portal. Integrating OPT rankings (top 100 OPT employers) is planned: the proxy and frontend are prepared to request and display a separate OPT dataset once a reliable source URL or processed JSON is added. If you want, I can implement the OPT pipeline next.

### Build for production

```powershell
npm run build
```

The production-ready site is output to `dist/`.

### Python backend

Install Python dependencies:

```powershell
python -m pip install -r requirements.txt
```

Run the data fetch/export script:

```powershell
python scripts/h1b_data_fetch.py
```

Output is written to:

- `output/h1b_employer_summary.json`

## Notes

- The frontend is a modern React app and does not use the previous static `styles.css`/`script.js` prototype files.
- The backend script is designed to work with the latest DOL FLAG CSV data and can use a custom URL with `--url`.
- The project has been verified with `npm run build` successfully.
