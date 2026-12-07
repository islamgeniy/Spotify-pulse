-- Spotify Pulse D1 Schema (SQLite)

CREATE TABLE IF NOT EXISTS account (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  spotify_user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  product TEXT,
  refresh_token TEXT NOT NULL,
  access_token TEXT,
  expires_at_ms INTEGER,
  last_synced_at_ms INTEGER,
  last_sync_added INTEGER DEFAULT 0,
  last_sync_error TEXT,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS plays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  played_at TEXT NOT NULL,
  played_at_ms INTEGER NOT NULL,
  track_name TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  album_name TEXT,
  album_image_url TEXT,
  spotify_track_id TEXT,
  spotify_artist_id TEXT,
  ms_played INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'api',
  UNIQUE(played_at, track_name, artist_name)
);

CREATE INDEX IF NOT EXISTS idx_plays_played_at_ms ON plays(played_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_plays_artist ON plays(artist_name);
CREATE INDEX IF NOT EXISTS idx_plays_track ON plays(track_name, artist_name);
CREATE INDEX IF NOT EXISTS idx_plays_track_id ON plays(spotify_track_id);

CREATE TABLE IF NOT EXISTS track_artwork (
  spotify_track_id TEXT PRIMARY KEY,
  image_url TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
