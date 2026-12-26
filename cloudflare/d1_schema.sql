-- AlaToo Guard — Cloudflare D1 Schema (SQLite)
-- Powers Dead Man's Switch safety sessions, cross-device rescue lookups,
-- and Telegram bot subscriber mapping.

CREATE TABLE IF NOT EXISTS safety_sessions (
  id TEXT PRIMARY KEY,
  edit_secret_hash TEXT NOT NULL,
  rescue_token TEXT NOT NULL UNIQUE,
  route_id TEXT NOT NULL,
  route_name TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL DEFAULT 'ru',
  hiker_name TEXT NOT NULL,
  group_size INTEGER,
  -- The group's invite code (/#/group/<code>): opens the limited group view, never the rescue page.
  group_token TEXT,
  contact_name TEXT NOT NULL,
  contact_channel TEXT NOT NULL DEFAULT '',
  telegram_chat_id TEXT,
  clothing_desc TEXT NOT NULL DEFAULT '',
  photo_data_url TEXT,
  status TEXT NOT NULL CHECK (status IN ('active', 'checked_in', 'overdue', 'cancelled')) DEFAULT 'active',
  deadline_at INTEGER NOT NULL,
  last_lat REAL,
  last_lon REAL,
  last_alt REAL,
  last_updated_at INTEGER NOT NULL,
  alert_sent_at INTEGER,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_overdue
  ON safety_sessions (status, deadline_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_sessions_token
  ON safety_sessions (rescue_token);

CREATE INDEX IF NOT EXISTS idx_sessions_group_token
  ON safety_sessions (group_token);

CREATE TABLE IF NOT EXISTS telegram_subscribers (
  chat_id TEXT PRIMARY KEY,
  username_lower TEXT,
  first_name TEXT,
  lang TEXT NOT NULL DEFAULT 'ru',
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tg_username
  ON telegram_subscribers (username_lower);

CREATE TABLE IF NOT EXISTS rescue_alerts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  recipient TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS community_reports (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('signal', 'shelter', 'water', 'hazard')),
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  elevation_m INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  operator_info TEXT NOT NULL DEFAULT '',
  author_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'verified', 'rejected')) DEFAULT 'pending',
  confirmations INTEGER NOT NULL DEFAULT 1,
  expires_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_community_reports_status
  ON community_reports (status, route_id);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 1,
  reset_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS report_confirmations (
  report_id TEXT NOT NULL,
  voter_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (report_id, voter_hash)
);

-- Weather reminders from the app's day plan ("remind me in Telegram the day before").
-- The worker also creates this table itself on first use. Rows are deleted after the hike date.
CREATE TABLE IF NOT EXISTS weather_reminders (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  elevation_m INTEGER NOT NULL,
  hike_date TEXT NOT NULL,
  lang TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  sent_at INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (chat_id, lat, lon, hike_date)
);

-- Health check: when the cron last ran (and the weekly summary was last sent). Created on first use.
CREATE TABLE IF NOT EXISTS worker_heartbeat (
  name TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  error TEXT
);

-- Usage numbers for the weekly summary: per day and event name only, no personal data.
CREATE TABLE IF NOT EXISTS daily_counts (
  day TEXT NOT NULL,
  key TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, key)
);

-- Contacts watching a timer (3 for solo hikes, up to 15 for groups); the first one is also kept in safety_sessions.telegram_chat_id.
CREATE TABLE IF NOT EXISTS session_watchers (
  session_id TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  -- 1: joined with the group's code; sees only the organizer's first name, route and deadline until an alarm.
  via_group INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (session_id, chat_id)
);

-- The hiker's own bot link: a reminder 30 minutes before the deadline with check-in buttons.
CREATE TABLE IF NOT EXISTS session_hikers (
  session_id TEXT PRIMARY KEY,
  link_code TEXT NOT NULL UNIQUE,
  chat_id TEXT,
  reminded_deadline INTEGER
);

-- After the alarm: repeats every 30 minutes (up to 3) until a contact taps "I am on it".
CREATE TABLE IF NOT EXISTS alarm_followups (
  session_id TEXT PRIMARY KEY,
  repeats INTEGER NOT NULL DEFAULT 0,
  last_sent_at INTEGER NOT NULL,
  acked_by TEXT,
  acked_name TEXT,
  acked_at INTEGER
);

-- "I am back" / "cancelled" messages Telegram did not take; the cron sends them again (cloudflare/endNotices.js).
CREATE TABLE IF NOT EXISTS end_notices (
  session_id TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  status TEXT NOT NULL,
  via_group INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_try_at INTEGER NOT NULL,
  PRIMARY KEY (session_id, chat_id)
);

-- Guide checks of routes (cloudflare/routeChecks.js). The contact is erased once the check is decided.
CREATE TABLE IF NOT EXISTS route_checks (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL,
  route_name TEXT NOT NULL DEFAULT '',
  guide_name TEXT NOT NULL,
  guide_org TEXT NOT NULL DEFAULT '',
  guide_contact TEXT,
  walked_on TEXT NOT NULL,
  verdict TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  track_json TEXT,
  track_km REAL,
  near_share REAL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);

-- New routes proposed by guides (cloudflare/routeProposals.js). The contact is erased once decided.
CREATE TABLE IF NOT EXISTS route_proposals (
  id TEXT PRIMARY KEY,
  route_name TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'ru',
  difficulty TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  guide_name TEXT NOT NULL,
  guide_org TEXT NOT NULL DEFAULT '',
  guide_contact TEXT,
  walked_on TEXT NOT NULL,
  track_json TEXT NOT NULL,
  track_km REAL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);

-- Friday weekend weather digest subscriptions (cloudflare/weekendDigest.js).
-- The worker also creates this table itself on first use.
CREATE TABLE IF NOT EXISTS weekend_digest_subs (
  chat_id TEXT PRIMARY KEY,
  region TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'ru',
  last_sent_friday TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_weekend_digest_sent
  ON weekend_digest_subs (last_sent_friday);
