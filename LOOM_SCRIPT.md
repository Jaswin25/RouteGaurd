# RouteGuard — Loom Video Walkthrough Script (8:30)

**Target Duration:** ~8 minutes 30 seconds  
**Setup Before Recording:**
1. Start Django backend (`backend\.venv\Scripts\python.exe backend\manage.py runserver 127.0.0.1:8000`) and React frontend (`npm --prefix frontend run dev`).
2. Open `http://127.0.0.1:5173` in a clean browser window at desktop resolution (`1440×900`).
3. Have a terminal tab ready showing `pytest -v` and `npm test` passing, plus the project open to `backend/routing/services/`.

---

## [0:00 – 0:45] Project Introduction & Problem Statement
- **Action:** Show the RouteGuard dashboard on screen.
- **Talking Points:**
  - "Hi, I'm [Name], and this is **RouteGuard**, a weather-aware commercial truck routing application."
  - "Standard navigation apps optimize for shortest travel time, but for a 35,000 to 45,000 lb commercial truck, crosswinds, heavy rainfall, or snowfall along a corridor can create severe rollover and road-closure hazards."
  - "RouteGuard generates up to three distinct truck-compatible routes, samples weather along actual route geometry at each checkpoint's exact estimated arrival time, applies load-weight wind overrides, and deterministically recommends the safest corridor."

---

## [0:45 – 1:30] Technology Stack & Architecture
- **Action:** Briefly gesture to the UI regions (left Trip Planner sidebar, right MapLibre map, bottom 48h timeline), or show the Mermaid diagram in `README.md`.
- **Talking Points:**
  - "On the frontend, RouteGuard uses **React, TypeScript, Tailwind CSS, TanStack Query, and MapLibre GL JS** with vector tiles from OpenFreeMap."
  - "On the backend, it's **Python, Django, and Django REST Framework**, backed by SQLite locally and PostgreSQL in production."
  - "For geospatial and weather data, it integrates **Valhalla** for truck-aware routing, **Photon** for address autocomplete, and **Open-Meteo** for batched hourly weather forecasts—all cached in Django and organized into dedicated backend services."

---

## [1:30 – 3:00] Live Route Generation Demonstration
- **Action:**
  1. Type `"Chicago"` in **Origin** to show live Photon autocomplete, then click **Sample Trip** (`Chicago, IL → Indianapolis, IN`, `35,000 lb`, `25 mi` interval, current departure time).
  2. Point out the displayed local departure timezone below the date/time input.
  3. Watch the three routes load onto the map simultaneously.
- **Talking Points:**
  - "Address autocomplete is debounced and cancels obsolete requests with `AbortController`."
  - "When we submit, Django requests alternative truck routes from Valhalla using `costing: "truck"` with our load weight converted to metric tons, deduplicates similar corridors, and uses perpendicular `through` waypoints when needed to discover distinct corridors without ever fabricating routes."
  - "All three routes render simultaneously on the map: alternative routes appear semi-transparent and clickable, while the recommended route is highlighted with risk-colored segments and a green **Recommended** badge."
  - Click **Compare** in the header to show the side-by-side comparison table, then close it.

---

## [3:00 – 4:00] Weather Checkpoints & Estimated Arrival Times
- **Action:**
  1. Expand **View Details** on Route 1 to show the checkpoint list.
  2. Click two checkpoints along the route on the map to open `CheckpointPopup`.
- **Talking Points:**
  - "RouteGuard does not check straight-line distance or current weather everywhere."
  - "In `checkpoint_service.py`, we decode Valhalla's `polyline6` geometry, compute cumulative Haversine distance, and interpolate checkpoints every 10, 25, or 50 miles—including the origin and exact shorter final segment to the destination."
  - "We map maneuver segment durations onto polyline vertices internally in UTC, then match each checkpoint's ETA to the corresponding Open-Meteo hourly forecast slot. Clicking any checkpoint shows its arrival time, temperature, wind speed and gusts, rain rate, snow rate, and exact risk explanation."

---

## [4:00 – 5:00] Risk Calculation & Load Weight Rules
- **Action:** Open `backend/routing/services/risk_service.py` or click **Settings** in the header to display the threshold reference.
- **Talking Points:**
  - "All risk calculations live on the backend in `risk_service.py` across five tiers: Low, Moderate, High, Severe, and No Travel—plus `Unknown` whenever forecast data is missing, which is never downgraded to Low."
  - "We evaluate wind speed, rainfall rate (`rain`), and snowfall rate (`snowfall`), and apply load-weight wind overrides: 45–54.9 mph wind with a load over 30,000 lb escalates to **No Travel**, and 35–44.9 mph wind with a load over 40,000 lb escalates to **Severe**."
  - "Each segment conservatively inherits the higher risk of its two endpoint checkpoints, and risk-category miles sum accurately to the total route distance."

---

## [5:00 – 6:00] Route Recommendation Algorithm
- **Action:** Point to the Recommendation Banner at the top of Route Results and open `backend/routing/services/recommendation_service.py`.
- **Talking Points:**
  - "Our recommendation engine in `recommendation_service.py` is deterministic."
  - "First, any route with `No Travel` miles or incomplete weather coverage is excluded from verified safe recommendations. If every route has `No Travel`, RouteGuard advises delaying departure."
  - "Eligible routes are sorted lexicographically by fewest Severe miles, fewest High-risk miles, lowest distance-weighted average risk score, and shortest travel duration."

---

## [6:00 – 7:00] Weather Heatmap & Forecast Slider
- **Action:**
  1. Scrub the bottom timeline slider from `+0h` to `+24h` and `+48h`, and click **Play**.
  2. Adjust **Opacity** and toggle **Heatmap** / **Checkpoints** on the map toolbar.
- **Talking Points:**
  - "Below the map is the 0-to-48-hour corridor forecast timeline, loaded asynchronously via `POST /api/heatmap/` so route results appear right away."
  - "The backend builds an adaptive bounding-box grid around all three corridors, batches Open-Meteo queries, and returns 49 hourly risk frames."
  - "On the frontend, `WeatherHeatmap.tsx` renders each frame onto an offscreen canvas using bilinear spatial interpolation and updates a MapLibre `ImageSource` directly—giving smooth playback with zero map reloads, zero API calls while scrubbing, and zero density distortion."

---

## [7:00 – 8:00] Backend Structure, Testing & Performance Optimizations
- **Action:** Switch to the terminal and show `pytest -v` and `npm test`, then show `backend/routing/tests/`.
- **Talking Points:**
  - "Every core service is isolated and unit-tested: `test_risk.py` verifies all boundary thresholds and load overrides, `test_checkpoints.py` tests polyline6 decoding, short final segments, segment-duration ETAs, and UTC conversions, `test_recommendation.py` tests lexicographic tie-breakers and unsafe exclusions, and `test_api.py` tests serializer validation and upstream failure handling."
  - "For performance, we pool HTTP connections, batch Open-Meteo coordinates, pre-parse hourly timestamp indices, cache responses in Django, and use GeoJSON layers instead of hundreds of DOM markers."

---

## [8:00 – 8:30] Conclusion & Future Improvements
- **Action:** Return to the full RouteGuard dashboard view.
- **Talking Points:**
  - "RouteGuard delivers real truck routing, ETA-matched hourly weather evaluation, deterministic load-aware risk scoring, and a smooth 48-hour corridor heatmap."
  - "Future enhancements include self-hosted Valhalla/Photon instances for high-volume dispatch, NWS severe weather alert polygons, and Hours-of-Service rest-stop planning. Thanks for watching!"
