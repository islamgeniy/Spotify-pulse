-- Covering indexes for fast streak scans, discovery NOT EXISTS lookups, and entity deep-dives
CREATE INDEX IF NOT EXISTS idx_plays_time_ms_played ON plays(played_at_ms, ms_played);
CREATE INDEX IF NOT EXISTS idx_plays_artist_time ON plays(artist_name, played_at_ms);
CREATE INDEX IF NOT EXISTS idx_plays_track_time ON plays(track_name, artist_name, played_at_ms);
