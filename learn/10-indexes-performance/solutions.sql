-- Solutions: 10 Indexes & performance  (database: sql_performance)
-- Re-run setup.sql to drop all the indexes and start over.
\c sql_performance
\timing on

-- 1  Index Scan using orders_pkey (primary keys are indexed automatically)
EXPLAIN SELECT * FROM orders WHERE order_id = 12345;
-- 2  Seq Scan on orders (reads all 300k rows)
EXPLAIN ANALYZE SELECT * FROM orders WHERE customer_id = 42;
-- 3  EXPLAIN only estimates; EXPLAIN ANALYZE really RUNS the query. Wrap UPDATE/DELETE in BEGIN ... ROLLBACK.
BEGIN;
EXPLAIN ANALYZE UPDATE orders SET amount = amount WHERE order_id < 100;
ROLLBACK;

-- 4  Now a Bitmap Index Scan / Index Scan, much faster
CREATE INDEX orders_customer_id_idx ON orders (customer_id);
EXPLAIN ANALYZE SELECT * FROM orders WHERE customer_id = 42;
-- 5
CREATE INDEX customers_email_idx ON customers (email);
EXPLAIN ANALYZE SELECT * FROM customers WHERE email = 'user777@outlook.com';
EXPLAIN ANALYZE SELECT * FROM customers WHERE lower(email) = 'user777@outlook.com';   -- Seq Scan
CREATE INDEX customers_lower_email_idx ON customers (lower(email));
EXPLAIN ANALYZE SELECT * FROM customers WHERE lower(email) = 'user777@outlook.com';   -- uses it
-- 6  a full year is ~1/3 of the table, so a Seq Scan is cheaper than jumping around the index
CREATE INDEX orders_created_at_idx ON orders (created_at);
EXPLAIN ANALYZE SELECT * FROM orders WHERE created_at >= '2024-12-01';
EXPLAIN ANALYZE SELECT * FROM orders WHERE created_at >= '2023-01-01' AND created_at < '2024-01-01';
-- 7  'completed' matches most of the table -> index is useless, planner reads sequentially
CREATE INDEX orders_status_idx ON orders (status);
EXPLAIN ANALYZE SELECT * FROM orders WHERE status = 'pending';
EXPLAIN ANALYZE SELECT * FROM orders WHERE status = 'completed';
-- 8
CREATE INDEX orders_pending_idx ON orders (created_at) WHERE status = 'pending';
EXPLAIN ANALYZE SELECT * FROM orders WHERE status = 'pending' ORDER BY created_at;
SELECT pg_size_pretty(pg_relation_size('orders_status_idx'))  AS full_index,
       pg_size_pretty(pg_relation_size('orders_pending_idx')) AS partial_index;
DROP INDEX orders_status_idx;

-- 9  no Sort node: rows come out of the index already in order
CREATE INDEX orders_customer_created_idx ON orders (customer_id, created_at DESC);
EXPLAIN ANALYZE SELECT * FROM orders WHERE customer_id = 42 ORDER BY created_at DESC LIMIT 10;
-- 10 not efficiently: created_at is the 2nd column, the index is sorted by customer_id first
EXPLAIN SELECT * FROM orders WHERE created_at >= '2024-06-01';
-- 11
CREATE INDEX orders_customer_incl_amount_idx ON orders (customer_id) INCLUDE (amount);
VACUUM orders;
EXPLAIN ANALYZE SELECT customer_id, SUM(amount) FROM orders
WHERE customer_id BETWEEN 100 AND 200 GROUP BY customer_id;

-- 12 an expression on the column hides it from a plain index
CREATE INDEX orders_amount_idx ON orders (amount);
EXPLAIN ANALYZE SELECT * FROM orders WHERE amount > 4900;
EXPLAIN ANALYZE SELECT * FROM orders WHERE amount + 0 > 4900;
-- 13 prefix LIKE can use text_pattern_ops; a leading % cannot (needs pg_trgm + GIN)
CREATE INDEX orders_coupon_idx ON orders (coupon_code text_pattern_ops);
EXPLAIN ANALYZE SELECT * FROM orders WHERE coupon_code LIKE 'SAVE5%';
EXPLAIN ANALYZE SELECT * FROM orders WHERE coupon_code LIKE '%50';
-- 14 the range version is "sargable" and can use orders_created_at_idx
EXPLAIN SELECT COUNT(*) FROM orders WHERE EXTRACT(YEAR FROM created_at) = 2023;
EXPLAIN SELECT COUNT(*) FROM orders WHERE created_at >= '2023-01-01' AND created_at < '2024-01-01';
-- 15 (inside a transaction so the test rows disappear)
BEGIN;
INSERT INTO orders SELECT 1000000 + g, 1, 'completed', 10, now(), NULL FROM generate_series(1, 10000) g;
ROLLBACK;
-- 16
SELECT indexrelname, idx_scan, pg_size_pretty(pg_relation_size(indexrelid)) AS size
FROM pg_stat_user_indexes WHERE relname = 'orders' ORDER BY idx_scan;

-- 17
EXPLAIN ANALYZE
SELECT c.customer_id, c.full_name, SUM(o.amount) AS revenue
FROM orders o JOIN customers c USING (customer_id)
WHERE o.status = 'completed' AND o.created_at >= '2024-01-01' AND o.created_at < '2025-01-01'
GROUP BY c.customer_id, c.full_name
ORDER BY revenue DESC LIMIT 10;
-- 18 (orders_customer_created_idx makes each NOT EXISTS probe an index lookup)
EXPLAIN ANALYZE
SELECT c.* FROM customers c
WHERE c.country = 'IN' AND c.is_active
  AND NOT EXISTS (SELECT 1 FROM orders o
                  WHERE o.customer_id = c.customer_id
                    AND o.created_at >= '2024-01-01' AND o.created_at < '2025-01-01');
