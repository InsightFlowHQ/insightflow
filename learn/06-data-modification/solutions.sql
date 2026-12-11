-- Solutions: 06 DML  (database: sql_dml)
-- These change data! Re-run setup.sql afterwards to reset.
\c sql_dml

-- 1
INSERT INTO suppliers (name, country) VALUES ('Chennai Metals', 'India');
-- 2
INSERT INTO products (sku, name, category, supplier_id, price, stock) VALUES
('SKU-101', 'Allen Key Set', 'Tools', 1, 249, 40),
('SKU-102', 'Night Lamp', 'Electrical', 6, 349, 25),
('SKU-103', 'Jute Rug', 'Decor', 9, 1199, 10);
-- 3
INSERT INTO products (sku, name, category, supplier_id, price)
VALUES ('SKU-104', 'Saffron 1g', 'Spices', 4, 450)
RETURNING product_id, sku;
-- 4 fails: violates check constraint "products_price_check"
-- INSERT INTO products (sku, name, category, price) VALUES ('SKU-999', 'Bad', 'Tools', -5);
-- 5
INSERT INTO archived_movements
SELECT * FROM stock_movements WHERE moved_at < '2025-07-01';

-- 6
UPDATE products SET price = ROUND(price * 1.05, 2) WHERE category = 'Spices';
-- 7
UPDATE products SET stock = -3 WHERE sku = 'SKU-001';
UPDATE products SET stock = 0 WHERE stock < 0;
-- 8
UPDATE suppliers SET is_active = true WHERE name = 'Milano Design' RETURNING *;
-- 9
UPDATE products p
SET stock = p.stock + m.delta, updated_at = now()
FROM (SELECT product_id, SUM(quantity) AS delta FROM stock_movements GROUP BY product_id) m
WHERE m.product_id = p.product_id;
-- 10 (better: do both in one statement)
UPDATE products SET price = ROUND(price * 1.05, 2), updated_at = now() WHERE category = 'Spices';

-- 11
DELETE FROM stock_movements WHERE reason = 'damaged' RETURNING movement_id;
-- 12
DELETE FROM stock_movements m USING archived_movements a WHERE a.movement_id = m.movement_id;
-- 13 fails: foreign key violation. Options: reassign products first, set supplier_id NULL,
-- or define the FK with ON DELETE SET NULL / ON DELETE CASCADE.
-- DELETE FROM suppliers WHERE supplier_id = 1;
UPDATE products SET supplier_id = NULL WHERE supplier_id = 5;
DELETE FROM suppliers WHERE supplier_id = 5;

-- 14
INSERT INTO products (sku, name, category, price, stock)
SELECT sku, name, category, new_price, 0 FROM price_list_staging
ON CONFLICT (sku) DO UPDATE
SET price = EXCLUDED.price, updated_at = now();
-- 15 (after resetting)
MERGE INTO products p
USING price_list_staging s ON s.sku = p.sku
WHEN MATCHED THEN
    UPDATE SET price = s.new_price, updated_at = now()
WHEN NOT MATCHED THEN
    INSERT (sku, name, category, price, stock) VALUES (s.sku, s.name, s.category, s.new_price, 0);
-- 16 (PostgreSQL 17+; movements must go first because of the foreign key)
DELETE FROM stock_movements m USING products p
WHERE p.product_id = m.product_id AND p.category = 'Decor'
  AND p.sku NOT IN (SELECT sku FROM price_list_staging);
MERGE INTO products p
USING price_list_staging s ON s.sku = p.sku
WHEN MATCHED THEN UPDATE SET price = s.new_price
WHEN NOT MATCHED THEN INSERT (sku, name, category, price) VALUES (s.sku, s.name, s.category, s.new_price)
WHEN NOT MATCHED BY SOURCE AND p.category = 'Decor' THEN DELETE;

-- 17
BEGIN;
DELETE FROM stock_movements;
SELECT COUNT(*) FROM stock_movements;   -- 0
ROLLBACK;
SELECT COUNT(*) FROM stock_movements;   -- back again
-- 18
SELECT product_id, name, price, ROUND(price * 0.9, 2) AS new_price FROM products WHERE category = 'Tools';
UPDATE products SET price = ROUND(price * 0.9, 2), updated_at = now() WHERE category = 'Tools';
