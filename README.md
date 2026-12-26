# CivicRoute

Photo-to-jurisdiction civic issue triage and routing anchored on Cumming, Forsyth County, and Metro Atlanta, GA (with Nominatim fallback for any US address).

## Architecture

1. **Stage 0 (PostGIS `ST_Contains`):** Deterministic boundary lookup against `jurisdiction_boundaries` before calling any LLM. Flags curb-edge ambiguity when a pin sits within 15 meters of a competing boundary.
2. **Stage 1 (Agent 1: Vision Defect Triage):** `gemini-2.5-flash` analyzes the field photo for defect category, asset type, severity, hazard clues, and normalized bounding box.
3. **Stage 2 (Agent 2: `pgvector` Policy RAG + Router):** `gemini-embedding-001` (768 dims) searches municipal ordinances, GDOT codes, utility tariffs, and demonstration HOA CC&R excerpts via `pgvector`, then routes the ticket with exact citations and a confidence score.
4. **Stage 3 (`ST_DWithin` + Cosine Deduplication):** Checks open tickets within 50 meters and cosine similarity >= 0.78 so neighbors can merge evidence photos and upvote instead of filing duplicate tickets.
5. **Stage 4 (Agent 3: Dispatch Formatter):** Outputs destination-specific payloads: Open311 GeoReport v2 JSON for City/County 311, CC&R-cited emails for HOAs, and structured reports for GDOT or utilities.
6. **Confidence Gate & Verification Queue:** Tickets with combined confidence below 78% or curb-edge ambiguity pause in the `/inbox` Verification Queue with competing jurisdictions shown side by side.

## Quick Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env.local` from `.env.example` and add your keys:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - Optional: `RESEND_API_KEY`, `DISPATCH_TEST_EMAIL`

3. Run the two SQL migrations in the Supabase SQL Editor (in order):
   - `supabase/migrations/001_civicroute_schema.sql`
   - `supabase/migrations/002_seed_ga_boundaries.sql`

4. Embed and upsert the policy/CC&R corpus into `pgvector`:
   ```bash
   npm run seed:policies
   ```

5. Start the development server:
   ```bash
   npm run dev
   ```

## Demo Walkthrough

- Open `/` and test the four sample scenarios:
  - **City Pothole** (215 Dahlonega St, Cumming, GA) -> City of Cumming Public Works, Open311 JSON.
  - **HOA Broken Gate** (Vickery demo zone) -> CC&R-cited HOA email.
  - **Highway Guardrail** (GA-400 Exit 14 corridor) -> GDOT District 1 report.
  - **Boundary Storm Drain** (Post Rd / Vickery curb edge) -> triggers the Verification Queue with side-by-side competing jurisdictions.
- Re-submit a similar pothole within 50m to trigger `ST_DWithin` + `pgvector` duplicate detection and merge as an upvote.
- Inspect active pins and PostGIS polygons on `/map`, and audit dispatched payloads or resolve queued tickets on `/inbox`.
