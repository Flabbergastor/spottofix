# CivicRoute Design System (`DESIGN.md`)

**Design Read:** Reading this as a flagship civic issue triage and spatial routing web app for Cumming, Forsyth County, and Metro Atlanta residents and hackathon judges, combining a **Municipal Wayfinding** identity with unified **Cartographic Survey & Wayfinding Vector** motion choreography, dial `ENERGY 3 / RHYTHM 3 / MOTION 3`.

## Identity
- **Product Name:** CivicRoute
- **Tagline:** One photo. The exact desk.
- **Logo Mark:** A 3-way route-fork inside a US street-sign rounded shield. The straight center arrow represents City/County 311, the left fork represents HOA/private community routing, and the right fork represents GDOT/Utility routing. The signal vermilion node marks the intake triage junction.
- **Voice & Copy (`R-02`, `R-16`, `R-38`):** Direct, civic-plain English. Zero em dashes, zero buzzwords, zero fabricated metrics or testimonials, honest setup banner when env keys are unset, explicit demonstration labels on sample photos and HOA demo zones.

## Verified Color Tokens (WCAG AA Checked via `contrast-check.py`)
Active palette stays within 2 core colors (Street-Sign Green + Neutral Limestone/Asphalt) + 1 accent (Signal Vermilion), plus functional jurisdiction status tints (`R-29`).

- **Light (`[data-theme="light"]`):** `--bg: #F7F5F0`, `--surface: #FFFFFF`, `--subtle: #ECE8DF`, `--ink: #172026` (15.16:1), `--muted: #49555D` (7.03:1), `--border: #C6C1B5`, `--border-strong: #736E63` (5.07:1), `--brand: #145A46` (8.14:1 w/ white), `--accent: #B83B17` (5.71:1 w/ white).
- **Dark (`[data-theme="dark"]`):** `--bg: #111518`, `--surface: #1A2024`, `--subtle: #232B30`, `--ink: #F2EFE9` (15.99:1), `--muted: #A8B3BA` (8.58:1), `--border: #374249`, `--border-strong: #7D8C96` (4.75:1), `--brand: #54C29E` (8.38:1 w/ `#111518`), `--accent: #F07B56` (6.71:1 w/ `#111518`).

## Surface, Glass & Motion Rationale (`R-07`, `R-10`, `R-11`, `R-12`, `R-19`)
- **Glassmorphism Dose Cap (`R-10`):** Liquid-glass translucency (`backdrop-filter: blur(18px) saturate(160%)` with refractive top inner rim) is applied strictly to **2 floating navigation chrome elements only**:
  1. Floating **Liquid-Glass Top Navigation Bar** (desktop/tablet) so it floats cleanly above scrolling maps and hero depth layers.
  2. Floating **Expanding-Pill Mobile Bottom Dock** (`< 640px`) so mobile content scrolls visibly underneath while the active route expands into a labeled pill.
  All content cards, forms, maps, and ledger rows stay matte, solid `--surface` / `--subtle`.
- **Printed Topographic Grain (`R-07`):** Subtle fixed SVG fractal-noise overlay (`opacity: 0.032`, `pointer-events: none`) unifies limestone and asphalt canvases like physical municipal survey maps.
- **Interactive Topographic Contour Wallpaper & Mouse Light (`R-07`, `R-19`):** Fixed cartographic elevation contour SVG (`0.065` Light / `0.09` Dark) grounds every route in Cumming/Forsyth survey geometry instead of a blank page. On fine-pointer desktop devices with motion enabled, a `rAF`-lerped (`0.12`) cursor spotlight (`540px` Wayfinding Green & Vermilion wash) and `300px` radial mask reveal sharper elevation lines beneath the pointer (`0.26` Light / `0.36` Dark) without React re-renders. Disabled cleanly on touch devices and `prefers-reduced-motion: reduce`.
- **Typography (`R-06`):** `Public Sans` (USWDS civic typeface) with dramatic display scale on the hero (`clamp(2.25rem, 1.4rem + 3.4vw, 4.25rem)`, `-0.04em` tracking) paired with `IBM Plex Mono` for coordinates, ticket IDs, latency timings, and Open311 JSON.
- **Radii (`R-11`):** Floating chrome capsules (`rounded-full`) deliberately separate navigation chrome from structured content (`16px` hero frame, `8px` panels, `6px` controls, `4px` badges).
- **Motion (`R-19`, Dial 2):**
  1. **Scroll-triggered IntersectionObserver reveals** applied automatically to direct children of `<main>`: `opacity: 0, translateY(30px)` -> `opacity: 1, translateY(0)` over `0.8s cubic-bezier(0.25, 1, 0.5, 1)`. The first child (above-the-fold hero/masthead) stays immediately visible to prevent blank first paint.
  2. **Perspective Multiplane Hero:** Scroll-linked concentric survey rings + 3 stacked offset cartographic planes translating subtly on desktop scroll (`rAF`-throttled).
  3. **Animated Theme Toggle:** Smooth SVG mask glide morphing Sun rays and Crescent Moon over `420ms cubic-bezier(0.25, 1, 0.5, 1)`.
  4. **Expanding Mobile Dock Pill:** Smooth active-tab label reveal (`240ms cubic-bezier(0.25, 1, 0.5, 1)`).
  Every animation disables cleanly under `@media (prefers-reduced-motion: reduce)`.

## Responsive Layout States (`R-03`, `antislop-layoutmobile`)
- **Phone (`< 640px`):** Single stacked column, floating expanding-pill bottom dock (`>= 44x44px` targets) with `pb-[calc(6rem+env(safe-area-inset-bottom))]` clearance on `<main>`.
- **Tablet (`640px - 1024px`):** Floating liquid-glass top bar, 2-column scenario filmstrip and balanced cards.
- **Desktop (`>= 1024px`):** Perspective multiplane hero above the fold, 4-card visual scenario filmstrip, asymmetric 5/7 triage workbench, and split map/feed view on `/map`.

## R-31 Design Decision Log
- **Why limestone + street-sign green + vermilion:** Grounds modern `21st.dev` motion and floating chrome in unmistakable US municipal signage rather than generic dark-indigo AI palettes.
- **Why liquid glass on nav chrome only:** Visually separates persistent navigation over scrolling maps and multiplane planes without sacrificing contrast inside forms or JSON payloads.
- **Why 0.8s ease-out scroll reveals:** Smooth, calm settle-in rhythm guides reading flow down from the hero into the field scenarios and triage workbench.
- **Why multiplane hero cards:** Immediately demonstrates CivicRoute's 3-layer systems engineering (PostGIS boundary -> Gemini Vision bbox -> Open311/CC&R payload) before the user even scrolls.
