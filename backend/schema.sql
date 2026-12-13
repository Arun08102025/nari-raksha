CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alias TEXT NOT NULL UNIQUE,
  email TEXT,
  phone TEXT,
  district TEXT NOT NULL DEFAULT 'Bengaluru Urban',
  state_name TEXT NOT NULL DEFAULT 'Karnataka',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trusted_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_alias TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sos_alerts (
  id TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'live_sos',
  district TEXT NOT NULL DEFAULT 'Bengaluru Urban',
  state_name TEXT NOT NULL DEFAULT 'Karnataka',
  lat DOUBLE PRECISION NOT NULL DEFAULT 12.9716,
  lng DOUBLE PRECISION NOT NULL DEFAULT 77.5946,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  nearest_station TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS community_reports (
  id TEXT PRIMARY KEY,
  alias TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Safety Concern',
  place_name TEXT NOT NULL DEFAULT 'Unspecified Location',
  district TEXT NOT NULL DEFAULT 'Bengaluru Urban',
  state_name TEXT NOT NULL DEFAULT 'Karnataka',
  description TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'Medium',
  status TEXT NOT NULL DEFAULT 'pending',
  upvotes INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS report_comments (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES community_reports(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO sos_alerts (
  id, alias, mode, district, state_name, lat, lng, note, status, nearest_station
)
VALUES (
  'SOS-1001',
  'Guardian-104',
  'live_sos',
  'Bengaluru Urban',
  'Karnataka',
  12.9716,
  77.5946,
  '',
  'ACTIVE',
  'Cubbon Park Women Police Station (0.8 km)'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO community_reports (
  id, alias, category, place_name, district, state_name, description, severity, status, upvotes
)
VALUES (
  'REP-201',
  'Guardian-208',
  'Poor Street Lighting',
  'MG Road Metro Exit B, Bengaluru',
  'Bengaluru Urban',
  'Karnataka',
  'Three streetlights near the side lane are out after 8 PM. Stay on the main boulevard.',
  'Medium',
  'verified',
  14
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO report_comments (id, report_id, alias, text)
VALUES (
  'COM-1',
  'REP-201',
  'Guardian-119',
  'Confirmed, patrol van usually parks near gate 2 after 9 PM.'
)
ON CONFLICT (id) DO NOTHING;