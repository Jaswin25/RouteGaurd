# RouteGuard — Weather-Aware Commercial Truck Routing

RouteGuard is a full-stack GIS and fleet safety web application that evaluates alternative commercial truck routes against forecasted weather conditions at each checkpoint's estimated arrival time (ETA) and recommends the safest corridor based on deterministic risk rules and load weight overrides.

---

## Key Features

- **Truck-Compatible Alternative Routing:** Generates up to 3 distinct truck-routable corridors via Valhalla (`costing: "truck"` with configurable weight, height, width, and axle load), with perpendicular via-waypoint discovery and geometric deduplication.
- **Address Autocomplete & Geocoding:** Debounced city/state/address search powered by Photon (or Geoapify via configuration).
- **Cumulative-Distance Checkpoint Interpolation:** Decodes route geometry (`polyline6`), calculates cumulative Haversine mileage, interpolates weather checkpoints at `10`, `25`, or `50` mile intervals (including origin and destination), and computes UTC-normalized checkpoint ETAs from maneuver segment durations (with documented proportional fallback).
- **ETA-Matched Open-Meteo Forecasts:** Batch-fetches hourly `wind_speed_10m` (mph), `wind_gusts_10m` (mph), `rain` (in/hr), `snowfall` (in/hr), `temperature_2m` (°F), and `weather_code` aligned to each checkpoint's exact arrival hour. Missing or out-of-range forecasts are marked `Unknown` and never downgraded to `Low`.
- **Deterministic Risk & Load Weight Engine:** Evaluates wind, rain, snow, and heavy-load wind overrides (`>30,000 lb` and `>40,000 lb`) with conservative segment risk assignment and human-readable explanations.
- **Deterministic Route Recommendation:** Excludes `No Travel` and incomplete-weather routes, then lexicographically ranks eligible routes by `(severe_miles, high_miles, average_risk, duration_seconds)`.
- **Interactive Map & 0–48h Corridor Heatmap:** Built with MapLibre GL JS using GPU-accelerated GeoJSON layers for risk-colored route segments and checkpoints, plus a bilinear-interpolated `<canvas>` weather risk heatmap with a smooth 0–48 hour playback slider.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, MapLibre GL JS, TanStack Query, Axios, Lucide React, Vitest |
| **Backend** | Python, Django, Django REST Framework, `django-cors-headers`, `httpx`, Django Cache, WhiteNoise, Gunicorn, Pytest |
| **Database** | SQLite (local development), PostgreSQL via `DATABASE_URL` + `dj-database-url` (production) |
| **External APIs** | Valhalla (routing), Photon / Geoapify (geocoding), Open-Meteo (weather), OpenFreeMap Positron / OSM (map tiles) |

---

## System Architecture

```mermaid
flowchart LR
    U["Driver / Dispatcher (React + MapLibre GL)"] -->|GET /api/geocode| API["Django REST API"]
    U -->|POST /api/routes| API
    U -->|POST /api/heatmap| API

    API --> GS["Geocoding Service"]
    GS -->|Autocomplete| PH["Photon / Geoapify"]

    API --> RS["Routing Service"]
    RS -->|Truck Alternates| VH["Valhalla / GraphHopper / OSRM"]

    API --> CS["Checkpoint Service"]
    CS -->|Cumulative Miles + Segment ETAs| WS["Weather Service"]
    WS -->|Batched Hourly Forecast| OM["Open-Meteo API"]

    WS --> RK["Risk & Load Override Service"]
    RK --> RC["Deterministic Recommendation Service"]
    WS --> HM["Corridor Heatmap Grid Service (0-48h)"]

    API <--> CA["Django Cache (LocMem / Redis)"]
```

---

## Project Structure

```text
RouteGuard/
├── .env.example
├── .gitignore
├── docker-compose.yml
├── render.yaml
├── README.md
├── LOOM_SCRIPT.md
├── backend/
│   ├── Dockerfile
│   ├── manage.py
│   ├── pytest.ini
│   ├── requirements.txt
│   ├── config/
│   │   ├── settings.py
│   │   ├── urls.py
│   │   └── wsgi.py
│   └── routing/
│       ├── models.py
│       ├── serializers.py
│       ├── urls.py
│       ├── views.py
│       ├── services/
│       │   ├── geocoding_service.py
│       │   ├── routing_service.py
│       │   ├── checkpoint_service.py
│       │   ├── weather_service.py
│       │   ├── risk_service.py
│       │   ├── recommendation_service.py
│       │   └── heatmap_service.py
│       └── tests/
│           ├── test_risk.py
│           ├── test_checkpoints.py
│           ├── test_recommendation.py
│           └── test_api.py
└── frontend/
    ├── Dockerfile
    ├── .env.example
    ├── package.json
    ├── vercel.json
    ├── vite.config.ts
    ├── vitest.config.ts
    └── src/
        ├── App.tsx
        ├── main.tsx
        ├── index.css
        ├── pages/Dashboard.tsx
        ├── components/
        ├── hooks/
        ├── services/api.ts
        ├── types/
        └── utils/
```

---

## Prerequisites

- Python 3.11+ (tested on Python 3.14)
- Node.js 20+ and npm 10+
- Optional: Docker & Docker Compose for containerized PostgreSQL deployment

---

## Installation & Local Setup

### 1. Configure Environment Variables

Copy `.env.example` to `.env` at the project root (or inside `backend/` and `frontend/.env`):

```bash
cp .env.example .env
cp frontend/.env.example frontend/.env
```

Default free-tier providers (`valhalla`, `photon`, `open-meteo`, `openfreemap`) work out of the box with **no private API keys required**.

### 2. Backend Setup (Django)

```bash
cd backend
python -m venv .venv

# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
python manage.py migrate
python manage.py check
python manage.py runserver 8000
```

### 3. Frontend Setup (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Environment Variables & Optional API Keys

| Variable | Default | Description |
| --- | --- | --- |
| `DJANGO_SECRET_KEY` | dev key | Strong random secret key in production |
| `DJANGO_DEBUG` | `True` | Set `False` in production |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | Comma-separated production hostnames |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173,...` | Comma-separated frontend origins |
| `DATABASE_URL` | empty (SQLite) | PostgreSQL connection URI for production |
| `REDIS_URL` | empty (LocMemCache) | Optional Redis URL for distributed caching |
| `ROUTING_PROVIDER` | `valhalla` | `valhalla`, `graphhopper`, or `osrm` |
| `GRAPHHOPPER_API_KEY` | empty | Obtain at [graphhopper.com](https://www.graphhopper.com/) if using `ROUTING_PROVIDER=graphhopper` |
| `GEOCODING_PROVIDER` | `photon` | `photon` or `geoapify` |
| `GEOAPIFY_API_KEY` | empty | Obtain at [geoapify.com](https://www.geoapify.com/) if using `GEOCODING_PROVIDER=geoapify` |
| `VITE_API_BASE_URL` | `http://localhost:8000/api` | Backend REST API URL |
| `VITE_MAP_STYLE_URL` | `https://tiles.openfreemap.org/styles/positron` | MapLibre vector style URL |

---

## Risk Calculation & Recommendation Methodology

### Risk Levels & Thresholds

| Level | Label | Wind (mph) | Rain (in/hr) | Snow (in/hr) | Map Color |
| --- | --- | --- | --- | --- | --- |
| `0` | **Low** | `< 25` | `< 0.10` | `< 0.5` | `#16A34A` |
| `1` | **Moderate** | `25 – 34.99` | `0.10 – 0.249` | `0.5 – 0.99` | `#EAB308` |
| `2` | **High** | `35 – 44.99` | `0.25 – 0.499` | `1.0 – 1.99` | `#F97316` |
| `3` | **Severe** | `45 – 54.99` | `0.50 – 1.00` | `2.0 – 3.0` | `#DC2626` |
| `4` | **No Travel** | `>= 55` | `> 1.00` | `> 3.0` | `#7F1D1D` |
| `null` | **Unknown** | Missing / out of range | Missing / out of range | Missing / out of range | `#94A3B8` |

Shared threshold boundaries resolve to the higher severity tier while preserving explicit `> 1.00` rain and `> 3.0` snow rules.

### Load Weight Override Rules

1. `wind >= 55 mph` → **No Travel** for every load weight.
2. `45 <= wind < 55 mph` AND `load_weight > 30,000 lb` → **No Travel**.
3. `35 <= wind < 45 mph` AND `load_weight > 40,000 lb` → **Severe** (unless another factor already triggers **No Travel**).

Final checkpoint risk is `max(wind_risk, rain_risk, snow_risk, load_override_risk)`.

### Weather Sampling & Segment Risk

1. Checkpoints are interpolated along cumulative Haversine polyline distance at `0`, `interval`, `2 * interval`, ..., `total_distance_miles`.
2. Checkpoint ETAs are calculated internally in UTC using routing maneuver durations across vertex ranges (falling back to proportional distance if maneuver timings are unavailable).
3. Each segment between checkpoint $i$ and $i+1$ conservatively takes `max(risk[i], risk[i+1])`, or `Unknown` if either endpoint lacks weather coverage.
4. Distance-weighted average risk equals $\frac{\sum (\text{segment\_risk} \times \text{segment\_miles})}{\text{evaluated\_miles}}$.

### Deterministic Recommendation Algorithm

1. Exclude any route with `no_travel_miles > 0`.
2. Exclude routes with incomplete weather coverage from verified safe recommendations.
3. Sort eligible routes lexicographically by:
   `(severe_risk_miles, high_risk_miles, average_risk_score, total_duration_seconds)`.

---

## Weather Heatmap Implementation (0–48h)

`POST /api/heatmap/` computes an adaptive `6×10`, `8×8`, or `10×6` bounding-box grid around all candidate routes, batch-fetches Open-Meteo hourly forecasts in 1–2 HTTP calls (cached in Django), and evaluates truck + load risk across 49 hourly frames (`+0h` to `+48h`).

On the client (`WeatherHeatmap.tsx`), each slider step renders a bilinear-interpolated RGBA `<canvas>` texture directly into a MapLibre `ImageSource` (`updateImage`), producing smooth spatial transitions with zero overlapping-point density inflation and zero map reloads.

---

## REST API Reference

### `GET /api/health/`
Returns service health and active routing/geocoding providers.

### `GET /api/geocode/?q=Chicago&limit=6`
Returns normalized location suggestions (`label`, `short_label`, `latitude`, `longitude`, `city`, `state`).

### `POST /api/routes/`
Evaluates up to 3 alternative routes, checkpoints, segment risks, and recommendation.

Request:
```json
{
  "origin": { "latitude": 41.8781, "longitude": -87.6298 },
  "destination": { "latitude": 39.7684, "longitude": -86.1581 },
  "departure_time": "2026-12-15T08:00:00-06:00",
  "load_weight": 35000,
  "sampling_interval": 25
}
```

### `POST /api/heatmap/`
Returns the 0–48h gridded weather risk forecast for the route corridor.

Request:
```json
{
  "route_geometries": [[[-87.6298, 41.8781], [-86.1581, 39.7684]]],
  "reference_time": "2026-12-15T08:00:00-06:00",
  "load_weight": 35000,
  "hours": 48
}
```

---

## Testing

### Backend (Pytest)
```bash
cd backend
pytest -v
```

### Frontend (Vitest + TypeScript + Production Build)
```bash
cd frontend
npm test
npm run build
```

---

## Deployment

### Backend on Render + PostgreSQL
1. Push this repository to GitHub.
2. In Render, create a **Blueprint** from `render.yaml` (provisions both the Django web service and managed PostgreSQL database).
3. Set `DJANGO_ALLOWED_HOSTS` to your Render domain (e.g., `routeguard-backend.onrender.com`) and `CORS_ALLOWED_ORIGINS` to your Vercel URL (e.g., `https://routeguard.vercel.app`).

### Frontend on Vercel
1. Import the repository into Vercel with **Root Directory** set to `frontend`.
2. Set environment variables:
   - `VITE_API_BASE_URL=https://your-render-backend.onrender.com/api`
   - `VITE_MAP_STYLE_URL=https://tiles.openfreemap.org/styles/positron`
3. Deploy (`vercel.json` handles SPA rewrites).

---

## Known Limitations & Future Improvements

- **Public Rate Limits:** Free public Valhalla and Photon instances enforce fair-use rate limits; heavy production fleets should self-host Valhalla/Photon or configure commercial API keys (`GRAPHHOPPER_API_KEY`, `GEOAPIFY_API_KEY`).
- **Forecast Horizon:** Open-Meteo provides hourly forecasts up to ~7 days; departure dates far outside that window return `Unknown` weather status rather than guessing `Low`.
- **Future Enhancements:** Multi-stop dispatch waypoints, live NWS severe weather polygon overlays, HOS (Hours of Service) rest-break scheduling, and persistent fleet trip history in PostgreSQL.
