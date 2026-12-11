// Rebuilds samples/acme_retail.sqlite from samples/acme_retail.sql, so both engines get the same sample data.
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { PGlite } from '@electric-sql/pglite';

const out = new URL('../samples/acme_retail.sqlite', import.meta.url);
const pg = new PGlite();
await pg.exec(fs.readFileSync(new URL('../samples/acme_retail.sql', import.meta.url), 'utf8'));
fs.rmSync(out, { force: true });
const db = new DatabaseSync(out);
db.exec(`
CREATE TABLE regions (region_id INTEGER PRIMARY KEY, region_name TEXT NOT NULL, country TEXT NOT NULL);
CREATE TABLE stores (store_id INTEGER PRIMARY KEY, store_name TEXT NOT NULL, region_id INTEGER NOT NULL REFERENCES regions(region_id), opened_on DATE NOT NULL, store_type TEXT NOT NULL);
CREATE TABLE categories (category_id INTEGER PRIMARY KEY, category_name TEXT NOT NULL);
CREATE TABLE products (product_id INTEGER PRIMARY KEY, product_name TEXT NOT NULL, category_id INTEGER NOT NULL REFERENCES categories(category_id), unit_price NUMERIC(10,2) NOT NULL, unit_cost NUMERIC(10,2) NOT NULL, launched_on DATE NOT NULL);
CREATE TABLE customers (customer_id INTEGER PRIMARY KEY, full_name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, segment TEXT NOT NULL, region_id INTEGER NOT NULL REFERENCES regions(region_id), signup_date DATE NOT NULL, is_member BOOLEAN NOT NULL);
CREATE TABLE orders (order_id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(customer_id), store_id INTEGER NOT NULL REFERENCES stores(store_id), order_date DATE NOT NULL, channel TEXT NOT NULL, status TEXT NOT NULL, payment_type TEXT NOT NULL);
CREATE TABLE order_items (order_item_id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(order_id), product_id INTEGER NOT NULL REFERENCES products(product_id), quantity INTEGER NOT NULL, unit_price NUMERIC(10,2) NOT NULL, discount_pct NUMERIC(4,1) NOT NULL DEFAULT 0);
CREATE TABLE marketing_spend (month DATE NOT NULL, channel TEXT NOT NULL, spend NUMERIC(12,2) NOT NULL, clicks INTEGER NOT NULL, PRIMARY KEY (month, channel));
CREATE VIEW order_revenue AS
SELECT o.order_id, o.order_date, o.channel, o.status, o.store_id, o.customer_id,
       round(sum(i.quantity * i.unit_price * (1 - i.discount_pct / 100.0)), 2) AS revenue,
       round(sum(i.quantity * (i.unit_price * (1 - i.discount_pct / 100.0) - p.unit_cost)), 2) AS profit,
       sum(i.quantity) AS units
FROM orders o JOIN order_items i ON i.order_id = o.order_id JOIN products p ON p.product_id = i.product_id
GROUP BY o.order_id;`);
for (const t of ['regions', 'stores', 'categories', 'products', 'customers', 'orders', 'order_items', 'marketing_spend']) {
  const cols = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  const rows = (await pg.query(`SELECT ${cols.map((c) => `${c}::text`).join(', ')} FROM ${t} ORDER BY 1, 2`, [], { rowMode: 'array' })).rows;
  const ins = db.prepare(`INSERT INTO ${t} VALUES (${cols.map(() => '?').join(', ')})`);
  db.exec('BEGIN');
  for (const r of rows) ins.run(...r.map((v, i) => (cols[i] === 'is_member' ? (v === 'true' ? 1 : 0) : v)));
  db.exec('COMMIT');
  console.log(t, rows.length);
}
db.exec('CREATE INDEX order_items_order ON order_items (order_id); ANALYZE; VACUUM;');
db.close();
await pg.close();
console.log('samples/acme_retail.sqlite', Math.round(fs.statSync(out).size / 1024) + ' KB');
