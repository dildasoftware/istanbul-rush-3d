CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  board TEXT NOT NULL,
  name TEXT NOT NULL,
  value REAL NOT NULL,
  car TEXT NOT NULL,
  ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_board_value ON scores (board, value);
CREATE INDEX IF NOT EXISTS idx_ip_time ON scores (ip, created_at);
