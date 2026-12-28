CREATE TABLE families (
  id TEXT PRIMARY KEY,
  addr TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  remind_day INTEGER NOT NULL DEFAULT 1,
  remind_min INTEGER NOT NULL DEFAULT 1,
  feed TEXT NOT NULL UNIQUE,
  created INTEGER NOT NULL
);
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  recovery TEXT NOT NULL,
  consent_at INTEGER NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX users_family ON users(family_id);
CREATE TABLE sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE attempts (key TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX attempts_key ON attempts(key, at);
CREATE TABLE kids (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  birth TEXT NOT NULL,
  allergy TEXT NOT NULL DEFAULT '',
  pets TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  pickup TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  share TEXT NOT NULL DEFAULT 'skole,fritid,familie,lokal',
  created INTEGER NOT NULL
);
CREATE INDEX kids_family ON kids(family_id);
CREATE TABLE avail (
  kid_id TEXT NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
  d TEXT NOT NULL,
  s REAL NOT NULL,
  e REAL NOT NULL,
  PRIMARY KEY (kid_id, d)
) WITHOUT ROWID;
-- Et venskab er to rækker, én set fra hvert barn, så hver familie styrer sine egne kredse.
CREATE TABLE links (
  kid_id TEXT NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('ven','afventer','anmodning')),
  circles TEXT NOT NULL,
  tag TEXT NOT NULL DEFAULT '',
  wish INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  PRIMARY KEY (kid_id, friend_id)
) WITHOUT ROWID;
CREATE INDEX links_friend ON links(friend_id);
CREATE TABLE invites (
  code TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('ven','voksen')),
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  kid_id TEXT REFERENCES kids(id) ON DELETE CASCADE,
  circles TEXT NOT NULL DEFAULT '',
  tag TEXT NOT NULL DEFAULT '',
  by_name TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX invites_family ON invites(family_id);
CREATE TABLE plays (
  id TEXT PRIMARY KEY,
  kid_id TEXT NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('aftalt','spørger','forslag','aflyst')),
  d TEXT NOT NULL,
  s REAL NOT NULL,
  e REAL NOT NULL,
  venue_id TEXT REFERENCES kids(id) ON DELETE SET NULL,
  place TEXT NOT NULL DEFAULT '',
  addr TEXT NOT NULL DEFAULT '',
  drop_who TEXT NOT NULL,
  drop_t REAL NOT NULL,
  pick_who TEXT NOT NULL,
  pick_t REAL NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  open INTEGER NOT NULL DEFAULT 0,
  max INTEGER NOT NULL DEFAULT 4,
  circles TEXT NOT NULL DEFAULT '',
  series TEXT,
  winner TEXT,
  created INTEGER NOT NULL
);
CREATE INDEX plays_kid ON plays(kid_id, d);
CREATE INDEX plays_day ON plays(d);
CREATE UNIQUE INDEX plays_series ON plays(series, d) WHERE series IS NOT NULL;
CREATE TABLE guests (
  play_id TEXT NOT NULL REFERENCES plays(id) ON DELETE CASCADE,
  kid_id TEXT NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
  st TEXT NOT NULL CHECK (st IN ('ja','nej','afventer','lukket')),
  PRIMARY KEY (play_id, kid_id)
) WITHOUT ROWID;
CREATE INDEX guests_kid ON guests(kid_id);
CREATE TABLE ratings (
  play_id TEXT NOT NULL REFERENCES plays(id) ON DELETE CASCADE,
  kid_id TEXT NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
  v INTEGER NOT NULL,
  PRIMARY KEY (play_id, kid_id)
) WITHOUT ROWID;
CREATE INDEX ratings_kid ON ratings(kid_id);
CREATE TABLE reminded (
  play_id TEXT NOT NULL REFERENCES plays(id) ON DELETE CASCADE,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  PRIMARY KEY (play_id, family_id, kind)
) WITHOUT ROWID;
CREATE TABLE notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  tab TEXT NOT NULL DEFAULT 'aftaler',
  at INTEGER NOT NULL
);
CREATE INDEX notes_family ON notes(family_id, id);
CREATE TABLE subs (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_note INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX subs_user ON subs(user_id);
CREATE TABLE calendars (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  kid_id TEXT REFERENCES kids(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL
);
CREATE INDEX calendars_family ON calendars(family_id);
CREATE TABLE config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
