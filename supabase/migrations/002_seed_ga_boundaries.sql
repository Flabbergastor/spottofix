-- CivicRoute Seed Boundaries: Cumming / Forsyth County & Metro Atlanta, GA
-- Note: HOA subdivision polygons are simplified demonstration boundaries (is_demo_seeded = true).
-- Run this migration second in the Supabase SQL Editor.

SET search_path = public, extensions;

INSERT INTO public.jurisdiction_boundaries (
  name,
  entity_type,
  priority,
  contact_channel,
  contact_endpoint,
  open311_jurisdiction_id,
  is_demo_seeded,
  metadata,
  geom
) VALUES
-- 1. Unincorporated Forsyth County (broad county envelope, priority 50)
(
  'Forsyth County Roads & Stormwater',
  'county_311',
  50,
  'open311_json',
  'roads-stormwater@forsythco-demo.example',
  'forsythco.com',
  true,
  '{"region": "Forsyth County, GA", "note": "Simplified county boundary envelope for demo routing"}'::jsonb,
  ST_Multi(ST_GeomFromText(
    'POLYGON((-84.2900 34.0550, -84.0300 34.0550, -84.0300 34.3350, -84.2900 34.3350, -84.2900 34.0550))',
    4326
  ))
),

-- 2. Sawnee EMC Electric Distribution (utility context overlay, priority 40)
(
  'Sawnee EMC Electric Distribution',
  'utility',
  40,
  'utility_dot_report',
  'outages@sawnee-demo.example',
  NULL,
  true,
  '{"region": "Forsyth County, GA", "assets": ["utility poles", "transformers", "overhead lines", "security lights"]}'::jsonb,
  ST_Multi(ST_GeomFromText(
    'POLYGON((-84.2850 34.0600, -84.0350 34.0600, -84.0350 34.3300, -84.2850 34.3300, -84.2850 34.0600))',
    4326
  ))
),

-- 3. City of Cumming Public Works (municipal core, priority 70)
(
  'City of Cumming Public Works',
  'city_311',
  70,
  'open311_json',
  'publicworks@cumming-ga-demo.example',
  'cityofcumming.net',
  true,
  '{"region": "Downtown Cumming, GA", "note": "Simplified municipal boundary covering Dahlonega St, Market Place Blvd, and Cumming Square"}'::jsonb,
  ST_Multi(ST_GeomFromText(
    'POLYGON((-84.1650 34.1900, -84.1220 34.1900, -84.1220 34.2280, -84.1650 34.2280, -84.1650 34.1900))',
    4326
  ))
),

-- 4. GDOT District 1 - GA-400 / US-19 State Route Corridor (priority 90)
(
  'GDOT District 1 (GA-400 / US-19 Corridor)',
  'state_dot',
  90,
  'utility_dot_report',
  'district1-maintenance@dot-ga-demo.example',
  NULL,
  true,
  '{"region": "Forsyth County, GA", "route": "GA-400 / US-19 (Exits 12-16)", "assets": ["highway lanes", "guardrails", "ramps", "high-mast lighting"]}'::jsonb,
  ST_Multi(ST_GeomFromText(
    'POLYGON((-84.1800 34.0650, -84.1680 34.0650, -84.1260 34.2000, -84.0880 34.3250, -84.1000 34.3250, -84.1380 34.2000, -84.1800 34.0650))',
    4326
  ))
),

-- 5. GDOT District 1 - SR-20 (Buford Hwy / Canton Hwy) Corridor (priority 90)
(
  'GDOT District 1 (SR-20 Corridor)',
  'state_dot',
  90,
  'utility_dot_report',
  'district1-maintenance@dot-ga-demo.example',
  NULL,
  true,
  '{"region": "Cumming / Forsyth County, GA", "route": "SR-20", "assets": ["state highway pavement", "shoulders", "regulatory signage"]}'::jsonb,
  ST_Multi(ST_GeomFromText(
    'POLYGON((-84.2400 34.2020, -84.0650 34.1930, -84.0650 34.1965, -84.2400 34.2055, -84.2400 34.2020))',
    4326
  ))
),

-- 6. Vickery Community HOA (Demo Zone, priority 100)
-- Eastern boundary sits at lng -84.1920 so pin (34.1859, -84.1920) triggers curb-edge ambiguity vs Forsyth County
(
  'Vickery Community HOA (Demo Zone)',
  'hoa',
  100,
  'hoa_ccr_email',
  'management@vickery-hoa-demo.example',
  NULL,
  true,
  '{"region": "West Cumming / Post Rd, GA", "note": "Demonstration HOA polygon for private cul-de-sac, entry gate, and CC&R routing", "edge_road": "Post Road / Forsyth County ROW"}'::jsonb,
  ST_Multi(ST_GeomFromText(
    'POLYGON((-84.2050 34.1810, -84.1920 34.1810, -84.1920 34.1910, -84.2050 34.1910, -84.2050 34.1810))',
    4326
  ))
),

-- 7. Windermere Neighborhood HOA (Demo Zone, priority 100)
(
  'Windermere Neighborhood HOA (Demo Zone)',
  'hoa',
  100,
  'hoa_ccr_email',
  'board@windermere-hoa-demo.example',
  NULL,
  true,
  '{"region": "South Forsyth / Cumming, GA", "note": "Demonstration HOA polygon for common amenities, cluster mailboxes, and private streetlamps"}'::jsonb,
  ST_Multi(ST_GeomFromText(
    'POLYGON((-84.1420 34.1220, -84.1240 34.1220, -84.1240 34.1360, -84.1420 34.1360, -84.1420 34.1220))',
    4326
  ))
),

-- 8. City of Atlanta ATL311 Core Zone (Midtown / Downtown, priority 70)
(
  'City of Atlanta ATL311',
  'city_311',
  70,
  'open311_json',
  'atl311@atlanta-ga-demo.example',
  'atlantaga.gov',
  true,
  '{"region": "Midtown & Downtown Atlanta, GA", "note": "Simplified municipal zone for Atlanta demo routing"}'::jsonb,
  ST_Multi(ST_GeomFromText(
    'POLYGON((-84.4200 33.7300, -84.3550 33.7300, -84.3550 33.8000, -84.4200 33.8000, -84.4200 33.7300))',
    4326
  ))
)
ON CONFLICT (name) DO UPDATE SET
  entity_type = EXCLUDED.entity_type,
  priority = EXCLUDED.priority,
  contact_channel = EXCLUDED.contact_channel,
  contact_endpoint = EXCLUDED.contact_endpoint,
  open311_jurisdiction_id = EXCLUDED.open311_jurisdiction_id,
  is_demo_seeded = EXCLUDED.is_demo_seeded,
  metadata = EXCLUDED.metadata,
  geom = EXCLUDED.geom;
