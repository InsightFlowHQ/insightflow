-- Solutions: 02 Aggregation  (database: sql_aggregation)
\c sql_aggregation

-- 1
SELECT COUNT(*) FROM sales;
-- 2
SELECT SUM(quantity) FROM sales;
-- 3
SELECT MIN(unit_price), MAX(unit_price), ROUND(AVG(unit_price), 2) FROM products;
-- 4
SELECT SUM(revenue) AS total_revenue FROM sales_with_revenue;
-- 5
SELECT COUNT(DISTINCT product_id) FROM sales;

-- 6
SELECT channel, COUNT(*) AS n FROM sales GROUP BY channel ORDER BY n DESC;
-- 7
SELECT p.category, SUM(s.revenue) AS revenue
FROM sales_with_revenue s JOIN products p USING (product_id)
GROUP BY p.category ORDER BY revenue DESC;
-- 8
SELECT r.rep_name, SUM(s.revenue) AS revenue
FROM sales_with_revenue s JOIN sales_reps r USING (rep_id)
GROUP BY r.rep_id, r.rep_name ORDER BY revenue DESC;
-- 9
SELECT r.region, SUM(s.revenue) AS revenue
FROM sales_with_revenue s JOIN sales_reps r USING (rep_id)
GROUP BY r.region ORDER BY revenue DESC;
-- 10
SELECT customer_type, ROUND(AVG(discount_pct), 2) AS avg_discount
FROM sales GROUP BY customer_type;
-- 11
SELECT EXTRACT(YEAR FROM sale_date) AS yr, SUM(revenue)
FROM sales_with_revenue GROUP BY yr ORDER BY yr;
-- 12
SELECT DATE_TRUNC('month', sale_date)::date AS month, SUM(revenue)
FROM sales_with_revenue
WHERE sale_date >= '2025-01-01' AND sale_date < '2026-01-01'
GROUP BY month ORDER BY month;

-- 13
SELECT r.rep_name, COUNT(*) AS n
FROM sales s JOIN sales_reps r USING (rep_id)
GROUP BY r.rep_id, r.rep_name HAVING COUNT(*) > 15 ORDER BY n DESC;
-- 14
SELECT p.category, SUM(s.revenue) AS revenue
FROM sales_with_revenue s JOIN products p USING (product_id)
GROUP BY p.category HAVING SUM(s.revenue) > 5000000;
-- 15
SELECT p.name, COALESCE(SUM(s.quantity), 0) AS qty
FROM products p LEFT JOIN sales s USING (product_id)
GROUP BY p.product_id, p.name
HAVING COALESCE(SUM(s.quantity), 0) < 10 ORDER BY qty;
-- 16
SELECT r.region, ROUND(AVG(s.revenue), 2) AS avg_sale
FROM sales_with_revenue s JOIN sales_reps r USING (rep_id)
GROUP BY r.region
HAVING AVG(s.revenue) > (SELECT AVG(revenue) FROM sales_with_revenue);

-- 17
SELECT COUNT(*) FILTER (WHERE channel = 'Online')  AS online,
       COUNT(*) FILTER (WHERE channel = 'Retail')  AS retail,
       COUNT(*) FILTER (WHERE channel = 'Partner') AS partner
FROM sales;
-- 18
SELECT r.rep_name, r.annual_quota,
       COALESCE(SUM(s.revenue), 0) AS revenue_2025,
       COUNT(s.sale_id) AS sales_2025,
       ROUND(100 * COALESCE(SUM(s.revenue), 0) / r.annual_quota, 1) AS pct_of_quota
FROM sales_reps r
LEFT JOIN sales_with_revenue s
       ON s.rep_id = r.rep_id AND s.sale_date BETWEEN '2025-01-01' AND '2025-12-31'
GROUP BY r.rep_id, r.rep_name, r.annual_quota
ORDER BY pct_of_quota DESC;
-- 19
SELECT p.category,
       ROUND(SUM(s.quantity * (s.unit_price * (100 - s.discount_pct) / 100.0 - p.unit_cost)), 2) AS gross_profit
FROM sales s JOIN products p USING (product_id)
GROUP BY p.category ORDER BY gross_profit DESC;
-- 20 (NULL in a column = subtotal row)
SELECT r.region, s.channel, SUM(s.revenue) AS revenue
FROM sales_with_revenue s JOIN sales_reps r USING (rep_id)
GROUP BY ROLLUP (r.region, s.channel)
ORDER BY r.region NULLS LAST, s.channel NULLS LAST;
-- 21
SELECT category, STRING_AGG(name, ', ' ORDER BY name) AS products
FROM products GROUP BY category;
-- 22
SELECT DATE_TRUNC('month', sale_date)::date AS month, SUM(revenue) AS revenue
FROM sales_with_revenue GROUP BY month ORDER BY revenue DESC LIMIT 1;
-- 23
SELECT r.region,
       COUNT(DISTINCT r.rep_id) AS reps,
       COUNT(DISTINCT s.rep_id) AS active_reps_q4_2024
FROM sales_reps r
LEFT JOIN sales s ON s.rep_id = r.rep_id
                 AND s.sale_date BETWEEN '2024-10-01' AND '2024-12-31'
GROUP BY r.region;
