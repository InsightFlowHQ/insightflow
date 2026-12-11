-- Solutions: 04 Subqueries & CTEs  (database: sql_subqueries_ctes)
\c sql_subqueries_ctes

-- 1
SELECT * FROM products WHERE price > (SELECT AVG(price) FROM products);
-- 2
SELECT * FROM products WHERE price = (SELECT MAX(price) FROM products);
-- 3
SELECT * FROM customers WHERE customer_id IN (SELECT customer_id FROM orders);
SELECT * FROM customers c WHERE EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id);
-- 4
SELECT * FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id);
-- 5
SELECT p.name, p.price,
       (SELECT ROUND(AVG(p2.price), 2) FROM products p2 WHERE p2.category_id = p.category_id) AS category_avg
FROM products p;
-- 6
SELECT p.name, p.price FROM products p
WHERE p.price > (SELECT AVG(p2.price) FROM products p2 WHERE p2.category_id = p.category_id);
-- 7
SELECT c.name, (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.customer_id) AS orders
FROM customers c ORDER BY orders DESC;
-- 8
SELECT order_id, SUM(quantity * unit_price) AS total
FROM order_items GROUP BY order_id
HAVING SUM(quantity * unit_price) > ALL (
    SELECT SUM(oi.quantity * oi.unit_price)
    FROM order_items oi JOIN orders o USING (order_id)
    WHERE o.customer_id = 1 GROUP BY oi.order_id);

-- 9
WITH order_totals AS (
    SELECT order_id, SUM(quantity * unit_price) AS total FROM order_items GROUP BY order_id
)
SELECT * FROM order_totals ORDER BY total DESC LIMIT 10;
-- 10
WITH order_totals AS (
    SELECT order_id, SUM(quantity * unit_price) AS total FROM order_items GROUP BY order_id
)
SELECT c.city, ROUND(AVG(ot.total), 2) AS avg_order_value
FROM order_totals ot JOIN orders o USING (order_id) JOIN customers c USING (customer_id)
GROUP BY c.city ORDER BY avg_order_value DESC;
-- 11
WITH spend AS (
    SELECT o.customer_id, SUM(oi.quantity * oi.unit_price) AS total
    FROM orders o JOIN order_items oi USING (order_id)
    WHERE o.status IN ('delivered','shipped')
    GROUP BY o.customer_id
)
SELECT c.name, s.total
FROM spend s JOIN customers c USING (customer_id)
WHERE s.total > (SELECT AVG(total) FROM spend)
ORDER BY s.total DESC;
-- 12
WITH order_totals AS (
    SELECT o.order_id, o.customer_id, SUM(oi.quantity * oi.unit_price) AS total
    FROM orders o JOIN order_items oi USING (order_id)
    WHERE o.status IN ('delivered','shipped')
    GROUP BY o.order_id, o.customer_id
), customer_spend AS (
    SELECT customer_id, SUM(total) AS spend FROM order_totals GROUP BY customer_id
), tiers AS (
    SELECT customer_id, spend,
           CASE WHEN spend >= 300000 THEN 'Gold' WHEN spend >= 100000 THEN 'Silver' ELSE 'Bronze' END AS tier
    FROM customer_spend
)
SELECT tier, COUNT(*) FROM tiers GROUP BY tier ORDER BY tier;
-- 13
WITH monthly AS (
    SELECT DATE_TRUNC('month', o.order_date)::date AS month, SUM(oi.quantity * oi.unit_price) AS revenue
    FROM orders o JOIN order_items oi USING (order_id)
    WHERE o.status IN ('delivered','shipped') AND o.order_date >= '2025-01-01' AND o.order_date < '2026-01-01'
    GROUP BY 1
)
SELECT month, revenue, ROUND(100 * revenue / (SELECT SUM(revenue) FROM monthly), 1) AS pct_of_year
FROM monthly ORDER BY month;
-- 14 (uses the recursive idea from #18 to map every category to its top-level parent)
WITH RECURSIVE tree AS (
    SELECT category_id, category_id AS top_id FROM categories WHERE parent_id = 1
    UNION ALL
    SELECT c.category_id, t.top_id FROM categories c JOIN tree t ON c.parent_id = t.category_id
), qty AS (
    SELECT t.top_id, p.name, SUM(oi.quantity) AS qty
    FROM order_items oi JOIN products p USING (product_id) JOIN tree t ON t.category_id = p.category_id
    GROUP BY t.top_id, p.name
)
SELECT DISTINCT ON (q.top_id) c.name AS top_category, q.name AS best_seller, q.qty
FROM qty q JOIN categories c ON c.category_id = q.top_id
ORDER BY q.top_id, q.qty DESC;

-- 15
WITH RECURSIVE nums(n) AS (
    SELECT 1 UNION ALL SELECT n + 1 FROM nums WHERE n < 20
)
SELECT n FROM nums;
-- 16
WITH RECURSIVE paths AS (
    SELECT category_id, name, name::text AS path FROM categories WHERE parent_id IS NULL
    UNION ALL
    SELECT c.category_id, c.name, p.path || ' > ' || c.name
    FROM categories c JOIN paths p ON c.parent_id = p.category_id
)
SELECT * FROM paths ORDER BY path;
-- 17
WITH RECURSIVE sub AS (
    SELECT category_id, name FROM categories WHERE name = 'Electronics'
    UNION ALL
    SELECT c.category_id, c.name FROM categories c JOIN sub s ON c.parent_id = s.category_id
)
SELECT * FROM sub WHERE name <> 'Electronics';
-- 18
WITH RECURSIVE tree AS (
    SELECT category_id, name AS top_name FROM categories WHERE parent_id = 1
    UNION ALL
    SELECT c.category_id, t.top_name FROM categories c JOIN tree t ON c.parent_id = t.category_id
)
SELECT t.top_name, SUM(oi.quantity * oi.unit_price) AS revenue
FROM order_items oi
JOIN orders o USING (order_id)
JOIN products p USING (product_id)
JOIN tree t ON t.category_id = p.category_id
WHERE o.status IN ('delivered','shipped')
GROUP BY t.top_name ORDER BY revenue DESC;
-- 19
WITH RECURSIVE org AS (
    SELECT staff_id, name, title, manager_id, 1 AS level FROM staff WHERE manager_id IS NULL
    UNION ALL
    SELECT s.staff_id, s.name, s.title, s.manager_id, o.level + 1
    FROM staff s JOIN org o ON s.manager_id = o.staff_id
)
SELECT repeat('    ', level - 1) || name AS org_chart, title, level FROM org ORDER BY level, name;
-- 20
WITH RECURSIVE team AS (
    SELECT staff_id, name, salary FROM staff WHERE name = 'Mukesh Arora'
    UNION ALL
    SELECT s.staff_id, s.name, s.salary FROM staff s JOIN team t ON s.manager_id = t.staff_id
)
SELECT COUNT(*) - 1 AS reports, SUM(salary) AS total_salary_incl_mukesh FROM team;
-- 21
WITH RECURSIVE chain AS (
    SELECT staff_id, name, title, manager_id, 0 AS steps_up FROM staff WHERE name = 'Shabana Azmi'
    UNION ALL
    SELECT s.staff_id, s.name, s.title, s.manager_id, c.steps_up + 1
    FROM staff s JOIN chain c ON s.staff_id = c.manager_id
)
SELECT steps_up, name, title FROM chain ORDER BY steps_up;
-- 22
WITH RECURSIVE days(d) AS (
    SELECT DATE '2025-03-01' UNION ALL SELECT d + 1 FROM days WHERE d < DATE '2025-03-31'
)
SELECT d, COUNT(o.order_id) AS orders
FROM days LEFT JOIN orders o ON o.order_date = d
GROUP BY d ORDER BY d;
-- bonus
SELECT d::date, COUNT(o.order_id)
FROM generate_series(DATE '2025-03-01', DATE '2025-03-31', INTERVAL '1 day') d
LEFT JOIN orders o ON o.order_date = d::date
GROUP BY d ORDER BY d;
