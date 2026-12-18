// ترحيلات قاعدة البيانات: كل تعديل بيتسجل بمعرّف وبيتطبق مرة واحدة،
// واللي اتطبق بيتسجل في schema_migrations. أي تعديل جديد بيتضاف في الآخر.

export const MIGRATIONS = [
  {
    id: '001-core',
    statements: [
      `CREATE TABLE users (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        public_id     TEXT NOT NULL UNIQUE,
        name          TEXT NOT NULL,
        email         TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at    TEXT NOT NULL
      )`,
      `CREATE TABLE sessions (
        token      TEXT PRIMARY KEY,
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`,
      `CREATE TABLE shops (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        code       TEXT NOT NULL UNIQUE,
        name       TEXT NOT NULL,
        service    TEXT NOT NULL DEFAULT '',
        owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE shop_members (
        id        INTEGER PRIMARY KEY AUTOINCREMENT,
        shop_id   INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role      TEXT NOT NULL CHECK (role IN ('owner', 'staff')),
        joined_at TEXT NOT NULL,
        UNIQUE (shop_id, user_id)
      )`,
      `CREATE TABLE tickets (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        shop_id      INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
        day          TEXT NOT NULL,
        number       INTEGER NOT NULL,
        public_token TEXT NOT NULL UNIQUE,
        name         TEXT NOT NULL,
        status       TEXT NOT NULL DEFAULT 'waiting'
                     CHECK (status IN ('waiting', 'called', 'serving', 'done', 'no_show')),
        created_at   TEXT NOT NULL,
        called_at    TEXT,
        started_at   TEXT,
        ended_at     TEXT,
        UNIQUE (shop_id, day, number)
      )`,
      'CREATE INDEX idx_members_user ON shop_members(user_id)',
      'CREATE INDEX idx_members_shop ON shop_members(shop_id)',
      'CREATE INDEX idx_tickets_shop_day ON tickets(shop_id, day, status)',
      'CREATE INDEX idx_tickets_token ON tickets(public_token)',
    ],
  },
];

export async function migrate(client, { log = () => {} } = {}) {
  await client.execute(
    'CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)'
  );
  const done = await client.execute('SELECT id FROM schema_migrations');
  const applied = new Set(done.rows.map((row) => row.id));
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    await client.batch(
      [
        ...migration.statements.map((sql) => ({ sql, args: [] })),
        {
          sql: 'INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)',
          args: [migration.id, new Date().toISOString()],
        },
      ],
      'write'
    );
    log(`applied migration ${migration.id}`);
  }
}

export async function appliedMigrations(client) {
  const result = await client.execute('SELECT id, applied_at FROM schema_migrations ORDER BY id');
  return result.rows;
}
