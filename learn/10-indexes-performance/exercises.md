# 10 · Indexes & Performance

**Database:** `sql_performance`  
**Tables:** `customers` (5,000), `orders` (300,000) — big enough that indexes matter  
**Topics:** `EXPLAIN` vs `EXPLAIN ANALYZE`, Seq Scan vs Index Scan vs Bitmap Heap Scan vs Index Only Scan, B-tree indexes, composite indexes & column order, partial indexes, expression indexes, covering indexes (`INCLUDE`), when an index is *not* used, `pg_size_pretty`, `ANALYZE`

Only the primary keys are indexed to start with. For every exercise: run `EXPLAIN ANALYZE <query>` **before** and **after** your index and compare the plan and `Execution Time`.

Tip: in psql, `\timing on` prints how long each query takes. In pgAdmin, use the "Explain Analyze" button (F7 / Shift+F7) for a visual plan.

## Reading plans
1. `EXPLAIN SELECT * FROM orders WHERE order_id = 12345;` — what scan type and why?
2. `EXPLAIN ANALYZE SELECT * FROM orders WHERE customer_id = 42;` — note the scan type and time.
3. What's the difference between `EXPLAIN` and `EXPLAIN ANALYZE`? Why must you be careful running `EXPLAIN ANALYZE` on an `UPDATE`?

## Your first indexes
4. Create an index on `orders(customer_id)` and re-run #2. What changed?
5. Find a customer by email: `WHERE email = 'user777@outlook.com'`. Index it. Then try `WHERE lower(email) = ...` — is the index used? Fix it with an **expression index**.
6. Orders in the last 30 days of the data (`created_at >= '2024-12-01'`). Index `created_at`. Now try the whole of 2023 — is the index still used? Why not?
7. Pending orders: `WHERE status = 'pending'` (very rare) vs `WHERE status = 'completed'` (very common). Index `status` and compare the plans. Why does the planner ignore the index for 'completed'?
8. Replace #7's index with a **partial index** `WHERE status = 'pending'`. Compare sizes with `pg_size_pretty(pg_relation_size('index_name'))`.

## Composite & covering indexes
9. Query: a customer's orders sorted newest first: `WHERE customer_id = 42 ORDER BY created_at DESC LIMIT 10`. Create a composite index `(customer_id, created_at DESC)`. Is there still a Sort step?
10. Does an index on `(customer_id, created_at)` help `WHERE created_at >= '2024-06-01'` alone? Why / why not? (leftmost-prefix rule)
11. `SELECT customer_id, SUM(amount) FROM orders WHERE customer_id BETWEEN 100 AND 200 GROUP BY customer_id` — make it an **Index Only Scan** with `INCLUDE (amount)`. (You may need `VACUUM orders;` first.)

## When indexes don't help (or hurt)
12. `WHERE amount + 0 > 4000` vs `WHERE amount > 4000` with an index on amount. What's going on?
13. `WHERE coupon_code LIKE 'SAVE%'` — create an index with `text_pattern_ops` to support it. What about `LIKE '%50'`?
14. `WHERE EXTRACT(YEAR FROM created_at) = 2023` vs `WHERE created_at >= '2023-01-01' AND created_at < '2024-01-01'`. Which one can use the index?
15. Time 10,000 inserts with and without 5 extra indexes on `orders`. What's the cost of indexes?
16. List all indexes and their sizes for `orders` (`pg_indexes`, `pg_stat_user_indexes`). Which ones have never been used (`idx_scan = 0`)? Drop them.

## Joins & aggregates
17. Top 10 customers by completed revenue in 2024 (join + group). Look at the plan: Hash Join? Which indexes help?
18. Active Indian customers with no orders in 2024 (`NOT EXISTS`). Make it fast.

Answers: [`solutions.sql`](solutions.sql)
