# 02 · Aggregation & GROUP BY

**Database:** `sql_aggregation`  
**Tables:** `sales_reps` (30), `products` (30), `sales` (400) + view `sales_with_revenue` (sales plus a `revenue` column)  
**Topics:** COUNT/SUM/AVG/MIN/MAX, GROUP BY, HAVING, COUNT(DISTINCT), FILTER, GROUP BY on expressions/dates, ROLLUP/CUBE, STRING_AGG

`revenue = quantity * unit_price * (100 - discount_pct) / 100`

## Basics
1. How many sales rows are there?
2. Total quantity sold across all sales.
3. Lowest, highest and average `unit_price` in `products` (average rounded to 2 decimals).
4. Total revenue (use `sales_with_revenue`).
5. Number of distinct products that were ever sold.

## GROUP BY
6. Number of sales per channel.
7. Total revenue per product category (join `sales` to `products`), highest first.
8. Total revenue per sales rep (show the rep's name).
9. Total revenue per region.
10. Average discount per customer_type.
11. Revenue per **year** (hint: `EXTRACT(YEAR FROM sale_date)`).
12. Revenue per **month** of 2025 (hint: `DATE_TRUNC('month', sale_date)`).

## HAVING
13. Reps with more than 15 sales.
14. Categories whose total revenue is over 5,000,000.
15. Products sold fewer than 10 times **in total quantity** (include products that never sold — show 0).
16. Regions where the average sale value is above the overall average sale value.

## Going further
17. In one query, count Online sales, Retail sales and Partner sales as three columns (hint: `COUNT(*) FILTER (WHERE ...)`).
18. For every rep: total revenue, number of sales, and revenue as a % of their annual_quota *for 2025*.
19. Gross profit per category: `SUM(quantity * (unit_price*(100-discount)/100 - unit_cost))`.
20. Subtotals: revenue by region and channel **with region subtotals and a grand total** (hint: `GROUP BY ROLLUP(region, channel)`).
21. For each category, list its product names in one comma-separated string (hint: `STRING_AGG`).
22. The single best month (year + month) by revenue.
23. Per region: the number of reps, and the number of reps who made at least one sale in 2024-Q4.

Answers: [`solutions.sql`](solutions.sql)
