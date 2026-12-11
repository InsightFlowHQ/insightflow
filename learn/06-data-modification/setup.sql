-- Module 06: Changing data (INSERT, UPDATE, DELETE, RETURNING, UPSERT, MERGE)
-- Database: sql_dml  (a small warehouse inventory)
-- Re-run this file any time to reset the data after experimenting.
\set ON_ERROR_STOP on
SET client_min_messages = warning;
DROP DATABASE IF EXISTS sql_dml WITH (FORCE);
CREATE DATABASE sql_dml;
\c sql_dml
SET client_min_messages = warning;

CREATE TABLE suppliers (
    supplier_id  SERIAL PRIMARY KEY,
    name         TEXT NOT NULL UNIQUE,
    country      TEXT NOT NULL,
    is_active    BOOLEAN NOT NULL DEFAULT true
);
INSERT INTO suppliers (name, country, is_active) VALUES
('Bharat Traders','India',true),('Shenzhen Parts Co','China',true),('Deutsche Werkzeug','Germany',true),
('Lanka Spices','Sri Lanka',true),('Dhaka Textiles','Bangladesh',false),('Osaka Electronics','Japan',true),
('Texas Tools Inc','USA',true),('Milano Design','Italy',false),('Kathmandu Crafts','Nepal',true),
('Seoul Semicon','South Korea',true);

CREATE TABLE products (
    product_id   SERIAL PRIMARY KEY,
    sku          TEXT NOT NULL UNIQUE,
    name         TEXT NOT NULL,
    category     TEXT NOT NULL,
    supplier_id  INT REFERENCES suppliers(supplier_id),
    price        NUMERIC(10,2) NOT NULL CHECK (price >= 0),
    stock        INT NOT NULL DEFAULT 0,
    updated_at   TIMESTAMP NOT NULL DEFAULT now()
);
INSERT INTO products (sku, name, category, supplier_id, price, stock)
SELECT 'SKU-' || lpad(n::text, 3, '0'), name, cat, 1 + (n * 3) % 10, price, (n * 37) % 120
FROM unnest(
 ARRAY['Hammer','Screwdriver Set','Cordless Drill','Measuring Tape','Spirit Level','Wrench Set','Pliers','Utility Knife',
       'LED Bulb','Extension Cord','Smart Plug','Ceiling Fan','Table Fan','Power Strip','Torch','Battery Pack AA',
       'Cotton Towel','Bedsheet Set','Curtain Pair','Doormat','Cushion Cover',
       'Turmeric 500g','Chilli Powder 200g','Garam Masala 100g','Cardamom 50g','Black Pepper 100g',
       'Wooden Shelf','Brass Lamp','Clay Pot','Bamboo Basket'],
 ARRAY['Tools','Tools','Tools','Tools','Tools','Tools','Tools','Tools',
       'Electrical','Electrical','Electrical','Electrical','Electrical','Electrical','Electrical','Electrical',
       'Textiles','Textiles','Textiles','Textiles','Textiles',
       'Spices','Spices','Spices','Spices','Spices',
       'Decor','Decor','Decor','Decor'],
 ARRAY[450,799,3999,299,650,1499,349,199,
       149,599,999,2899,1799,699,399,249,
       499,1299,1599,399,299,
       120,90,150,320,210,
       2499,1899,499,699]::numeric[]
) WITH ORDINALITY AS t(name, cat, price, n);

CREATE TABLE stock_movements (
    movement_id  SERIAL PRIMARY KEY,
    product_id   INT NOT NULL REFERENCES products(product_id),
    moved_at     TIMESTAMP NOT NULL,
    quantity     INT NOT NULL,             -- positive = received, negative = shipped out
    reason       TEXT NOT NULL
);
INSERT INTO stock_movements (product_id, moved_at, quantity, reason)
SELECT 1 + (g * 7) % 30,
       TIMESTAMP '2025-06-01 09:00' + ((g * 613) % 4000) * INTERVAL '1 hour',
       CASE WHEN g % 3 = 0 THEN 10 + g % 40 ELSE -(1 + g % 8) END,
       CASE WHEN g % 3 = 0 THEN 'purchase' WHEN g % 11 = 0 THEN 'damaged' ELSE 'sale' END
FROM generate_series(1, 60) g;

-- Incoming price list from suppliers: some SKUs exist, some are new
CREATE TABLE price_list_staging (
    sku       TEXT PRIMARY KEY,
    name      TEXT NOT NULL,
    category  TEXT NOT NULL,
    new_price NUMERIC(10,2) NOT NULL
);
INSERT INTO price_list_staging
SELECT 'SKU-' || lpad(n::text, 3, '0'),
       COALESCE(p.name, 'New Item ' || n),
       COALESCE(p.category, (ARRAY['Tools','Electrical','Decor'])[1 + n % 3]),
       COALESCE(ROUND(p.price * 1.08, 0), 500 + n * 10)
FROM generate_series(16, 45) n
LEFT JOIN products p ON p.sku = 'SKU-' || lpad(n::text, 3, '0');

CREATE TABLE archived_movements (LIKE stock_movements INCLUDING ALL);
