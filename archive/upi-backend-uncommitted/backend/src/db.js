/* SQLite database (one file in DATA_DIR). Schema changes are numbered migrations kept in
   order below; each runs once and is recorded in PRAGMA user_version. */
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const MIGRATIONS = [
  `CREATE TABLE enquiries (
     id          INTEGER PRIMARY KEY,
     ref         TEXT NOT NULL UNIQUE,
     kind        TEXT NOT NULL CHECK (kind IN ('bulk','quote')),
     status      TEXT NOT NULL DEFAULT 'new',
     name        TEXT NOT NULL,
     phone       TEXT NOT NULL,
     email       TEXT,
     product     TEXT,
     message     TEXT,
     estimate    INTEGER NOT NULL DEFAULT 0,   -- SAMPLE estimate in rupees, worked out by the server
     ip_hash     TEXT,
     user_agent  TEXT,
     created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
     updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   );
   CREATE INDEX enquiries_status ON enquiries(status, created_at);
   CREATE TABLE logos (
     id          TEXT PRIMARY KEY,
     file        TEXT NOT NULL,
     mime        TEXT NOT NULL,
     bytes       INTEGER NOT NULL,
     orig_name   TEXT,
     created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   );
   CREATE TABLE enquiry_items (
     id          INTEGER PRIMARY KEY,
     enquiry_id  INTEGER NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
     product_id  TEXT NOT NULL,
     name        TEXT NOT NULL,
     size        TEXT NOT NULL,
     colour      TEXT NOT NULL,
     qty         INTEGER NOT NULL,
     custom      INTEGER NOT NULL DEFAULT 0,
     logo_id     TEXT REFERENCES logos(id),
     print_text  TEXT,
     unit_price  INTEGER NOT NULL,             -- SAMPLE "from" price per piece
     line_total  INTEGER NOT NULL
   );
   CREATE INDEX items_enquiry ON enquiry_items(enquiry_id);
   CREATE TABLE activity (
     id          INTEGER PRIMARY KEY,
     enquiry_id  INTEGER NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
     status_from TEXT,
     status_to   TEXT,
     note        TEXT,
     created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   );
   CREATE INDEX activity_enquiry ON activity(enquiry_id);`,

  /* 2 · pricing set by the owner, and orders with their proforma invoices (all money in paise) */
  `CREATE TABLE settings (
     key   TEXT PRIMARY KEY,
     value TEXT NOT NULL
   );
   CREATE TABLE prices (
     product_id TEXT NOT NULL,
     size       TEXT NOT NULL,
     paise      INTEGER NOT NULL CHECK (paise > 0),
     PRIMARY KEY (product_id, size)
   );
   CREATE TABLE orders (
     id             INTEGER PRIMARY KEY,
     ref            TEXT NOT NULL UNIQUE,
     token          TEXT NOT NULL,                 -- secret in the customer's invoice link
     status         TEXT NOT NULL DEFAULT 'pending_payment',
     name           TEXT NOT NULL,
     phone          TEXT NOT NULL,
     email          TEXT,
     company        TEXT,
     gstin          TEXT,
     billing        TEXT NOT NULL,                 -- JSON address
     shipping       TEXT NOT NULL,                 -- JSON address
     note           TEXT,
     subtotal       INTEGER NOT NULL,
     gst_rate       REAL NOT NULL DEFAULT 0,
     gst            INTEGER NOT NULL DEFAULT 0,
     total          INTEGER NOT NULL,
     currency       TEXT NOT NULL DEFAULT 'INR',
     sample_prices  INTEGER NOT NULL DEFAULT 1,
     payment_ref    TEXT,                          -- how it was paid, noted by the owner
     paid_at        TEXT,
     invoice_no     TEXT UNIQUE,
     invoice_at     TEXT,
     ip_hash        TEXT,
     created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
     updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   );
   CREATE INDEX orders_status ON orders(status, created_at);
   CREATE TABLE order_items (
     id          INTEGER PRIMARY KEY,
     order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
     product_id  TEXT NOT NULL,
     name        TEXT NOT NULL,
     size        TEXT NOT NULL,
     colour      TEXT NOT NULL,
     qty         INTEGER NOT NULL,
     custom      INTEGER NOT NULL DEFAULT 0,
     logo_id     TEXT REFERENCES logos(id),
     print_text  TEXT,
     unit        INTEGER NOT NULL,
     line        INTEGER NOT NULL
   );
   CREATE INDEX order_items_order ON order_items(order_id);
   CREATE TABLE order_activity (
     id          INTEGER PRIMARY KEY,
     order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
     status_from TEXT,
     status_to   TEXT,
     note        TEXT,
     created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   );
   CREATE INDEX order_activity_order ON order_activity(order_id);`,

  /* 3 · the UTR a customer says they paid with (a hint for the owner; never marks the order paid) */
  `ALTER TABLE orders ADD COLUMN payment_claim TEXT;
   ALTER TABLE orders ADD COLUMN claim_at TEXT;`,

  /* 4 · customer accounts: email + one-time code login, sessions, saved addresses; PIN-code cache */
  `CREATE TABLE customers (
     id            INTEGER PRIMARY KEY,
     email         TEXT NOT NULL UNIQUE,          -- lower-case; the login
     name          TEXT,
     phone         TEXT,
     created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
     last_login_at TEXT
   );
   CREATE TABLE login_codes (
     id          INTEGER PRIMARY KEY,
     email       TEXT NOT NULL,
     code_hash   TEXT NOT NULL,                   -- sha256, never the code itself
     expires_at  INTEGER NOT NULL,                -- ms since epoch
     attempts    INTEGER NOT NULL DEFAULT 0,
     used        INTEGER NOT NULL DEFAULT 0,
     created_at  INTEGER NOT NULL
   );
   CREATE INDEX login_codes_email ON login_codes(email, created_at);
   CREATE TABLE sessions (
     id          TEXT PRIMARY KEY,                -- sha256 of the cookie value
     customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
     expires_at  INTEGER NOT NULL,
     created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   );
   CREATE TABLE addresses (
     id          INTEGER PRIMARY KEY,
     customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
     label       TEXT,                            -- Home, Shop, Warehouse…
     name        TEXT NOT NULL,
     phone       TEXT NOT NULL,
     company     TEXT,
     gstin       TEXT,
     line1       TEXT NOT NULL,
     line2       TEXT,
     city        TEXT NOT NULL,
     state       TEXT NOT NULL,
     pin         TEXT NOT NULL,
     is_default  INTEGER NOT NULL DEFAULT 0,
     created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
     updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
   );
   CREATE INDEX addresses_customer ON addresses(customer_id);
   CREATE TABLE pincodes (
     pin        TEXT PRIMARY KEY,
     data       TEXT NOT NULL,                    -- JSON { city, state, areas } or {} when unknown
     fetched_at INTEGER NOT NULL
   );
   ALTER TABLE orders ADD COLUMN customer_id INTEGER REFERENCES customers(id);
   ALTER TABLE orders ADD COLUMN invoice_sent_at TEXT;
   CREATE INDEX orders_customer ON orders(customer_id, created_at);`,

  /* 5 · e-invoice details the owner copies from the GST portal / billing software, printed on the tax invoice */
  `ALTER TABLE orders ADD COLUMN irn TEXT;
   ALTER TABLE orders ADD COLUMN ack_no TEXT;
   ALTER TABLE orders ADD COLUMN ack_date TEXT;
   ALTER TABLE orders ADD COLUMN vehicle_no TEXT;`,
];

export function openDb(dataDir) {
  const mem = dataDir === ":memory:";
  if (!mem) fs.mkdirSync(path.join(dataDir, "uploads"), { recursive: true });
  const db = new Database(mem ? ":memory:" : path.join(dataDir, "storefront.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  const have = db.pragma("user_version", { simple: true });
  for (let v = have; v < MIGRATIONS.length; v++) {
    db.transaction(() => { db.exec(MIGRATIONS[v]); db.pragma(`user_version = ${v + 1}`); })();
  }
  return db;
}
