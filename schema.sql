-- EVENTOS STUDIO MÁRIO — esquema inicial (Cloudflare D1 / SQLite)
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'Outro',
  host_names TEXT,
  event_date TEXT,
  time TEXT,
  venue_name TEXT,
  venue_address TEXT,
  venue_city TEXT,
  venue_maps_url TEXT,
  description TEXT,
  subtitle TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  cover_image TEXT,
  gallery TEXT NOT NULL DEFAULT '[]',
  schedule TEXT NOT NULL DEFAULT '[]',
  template_id TEXT,
  rsvp_enabled INTEGER NOT NULL DEFAULT 1 CHECK (rsvp_enabled IN (0,1)),
  rsvp_note TEXT,
  accent TEXT,
  accent_soft TEXT,
  date_created TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE guests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact TEXT,
  allowed_companions INTEGER NOT NULL DEFAULT 0 CHECK (allowed_companions BETWEEN 0 AND 20),
  checked_in INTEGER NOT NULL DEFAULT 0 CHECK (checked_in IN (0,1)),
  checked_in_at TEXT,
  checkin_pin TEXT NOT NULL UNIQUE,
  rsvp_status TEXT NOT NULL DEFAULT 'pending' CHECK (rsvp_status IN ('pending','yes','no')),
  rsvp_message TEXT,
  date_created TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_guests_event ON guests(event);
CREATE INDEX idx_guests_event_contact ON guests(event, contact);
CREATE INDEX idx_events_status ON events(status);

-- Contadores para limitar pedidos (login e RSVP)
CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
