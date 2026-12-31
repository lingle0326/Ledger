-- One private book per Worker deployment. Scoping remains explicit on all reads/writes.
CREATE TABLE IF NOT EXISTS records(
 owner TEXT NOT NULL, id TEXT NOT NULL, rev TEXT NOT NULL, doc TEXT NOT NULL,
 merchant TEXT, paid INTEGER, stamp INTEGER,
 PRIMARY KEY(owner,id)
);
CREATE INDEX IF NOT EXISTS match_wallet ON records(owner,merchant,paid,stamp);
CREATE TABLE IF NOT EXISTS commits(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, op TEXT NOT NULL,
 fingerprint TEXT NOT NULL, valid INTEGER NOT NULL CHECK(valid=1), UNIQUE(owner,op)
);
CREATE INDEX IF NOT EXISTS last_commit ON commits(owner,seq);
CREATE TABLE IF NOT EXISTS sessions(
 token TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS shortcuts(
 owner TEXT PRIMARY KEY, token TEXT NOT NULL, changed INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS limits(
 bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, hits INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS limit_expiry ON limits(expires);
CREATE TABLE IF NOT EXISTS events(
 seq INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, stamp INTEGER NOT NULL, status TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS latest_event ON events(owner,seq);
