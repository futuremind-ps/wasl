import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type Db = DatabaseSync;

const MIGRATIONS: string[] = [`
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL DEFAULT 'رام الله',
  base_lat REAL NOT NULL DEFAULT 31.9038,
  base_lng REAL NOT NULL DEFAULT 35.2034,
  base_fee_minor INTEGER NOT NULL DEFAULT 1500,
  per_km_minor INTEGER NOT NULL DEFAULT 150,
  free_over_minor INTEGER NOT NULL DEFAULT 0,
  commission_minor INTEGER NOT NULL DEFAULT 500,
  currency TEXT NOT NULL DEFAULT 'ILS',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE zones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  city TEXT,
  center_lat REAL,
  center_lng REAL,
  radius_km REAL,
  fee_minor INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE drivers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  vehicle TEXT NOT NULL DEFAULT 'سيارة',
  capacity_orders INTEGER NOT NULL DEFAULT 20,
  capacity_kg REAL NOT NULL DEFAULT 100,
  status TEXT NOT NULL DEFAULT 'available',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  driver_id INTEGER REFERENCES drivers(id),
  tracking_code TEXT NOT NULL UNIQUE,
  delivery_code TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address_raw TEXT NOT NULL,
  parsed_json TEXT NOT NULL DEFAULT '{}',
  city TEXT,
  area TEXT,
  landmark TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  items_desc TEXT NOT NULL DEFAULT '',
  items_minor INTEGER NOT NULL DEFAULT 0,
  delivery_fee_minor INTEGER NOT NULL DEFAULT 0,
  discount_minor INTEGER NOT NULL DEFAULT 0,
  total_minor INTEGER NOT NULL DEFAULT 0,
  weight_kg REAL NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'new',
  source TEXT NOT NULL DEFAULT 'manual',
  route_position INTEGER,
  eta_minutes INTEGER,
  window_start TEXT,
  window_end TEXT,
  failure_reason TEXT,
  cash_collected_minor INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  assigned_at TEXT,
  picked_at TEXT,
  out_at TEXT,
  delivered_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_orders_company_status ON orders(company_id, status);
CREATE INDEX idx_orders_driver ON orders(driver_id, status);
CREATE TABLE settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  driver_id INTEGER NOT NULL REFERENCES drivers(id),
  date TEXT NOT NULL,
  expected_minor INTEGER NOT NULL,
  collected_minor INTEGER NOT NULL,
  discrepancy_minor INTEGER NOT NULL,
  commission_minor INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, driver_id, date)
);
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  order_id INTEGER REFERENCES orders(id),
  channel TEXT NOT NULL DEFAULT 'log',
  recipient TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'logged',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  actor TEXT NOT NULL DEFAULT 'system',
  action TEXT NOT NULL,
  entity TEXT NOT NULL DEFAULT '',
  entity_id INTEGER,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`];

export function openDb(path: string): Db {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime(\'now\')))');
  const applied = new Set(
    (db.prepare('SELECT version FROM schema_migrations').all() as { version: number }[]).map((r) => r.version),
  );
  MIGRATIONS.forEach((sql, i) => {
    const version = i + 1;
    if (!applied.has(version)) {
      db.exec('BEGIN');
      try {
        db.exec(sql);
        db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(version);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    }
  });
  return db;
}

export function audit(db: Db, companyId: number, actor: string, action: string, entity = '', entityId: number | null = null, detail = ''): void {
  db.prepare('INSERT INTO audit_log (company_id, actor, action, entity, entity_id, detail) VALUES (?,?,?,?,?,?)')
    .run(companyId, actor, action, entity, entityId, detail);
}

export function notify(db: Db, companyId: number, orderId: number | null, recipient: string, message: string): void {
  // Channel abstraction: the built-in "log" channel records the message.
  // WhatsApp/SMS providers plug in here (documented, not wired in v0.1).
  db.prepare('INSERT INTO notifications (company_id, order_id, channel, recipient, message) VALUES (?,?,?,?,?)')
    .run(companyId, orderId, 'log', recipient, message);
}
