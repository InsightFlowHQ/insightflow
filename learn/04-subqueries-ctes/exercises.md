# 04 · Subqueries & CTEs

**Database:** `sql_subqueries_ctes`  
**Tables:** `categories` (15, a tree), `customers` (40), `products` (30), `orders` (150), `order_items` (~375), `staff` (30, an org chart)  
**Topics:** scalar subqueries, IN / EXISTS subqueries, correlated subqueries, derived tables, `WITH` (CTEs), chained CTEs, `WITH RECURSIVE`

Order value = `SUM(quantity * unit_price)` from `order_items`. Only `delivered`/`shipped` orders count as "real" revenue.

## Subqueries
1. Products priced above the average product price.
2. The most expensive product (use a subquery, not `ORDER BY … LIMIT`).
3. Customers who have placed at least one order (`IN`). Then with `EXISTS`.
4. Customers who have **never** ordered.
5. For each product, show its price and the average price **of its category** (correlated subquery).
6. Products more expensive than the average price of their own category.
7. Each customer and their number of orders, using a scalar subquery in the SELECT list.
8. Orders whose total value is larger than **every** order of customer 1 (hint: `> ALL`).

## Derived tables & CTEs
9. Using a CTE, compute each order's total value, then show the top 10 orders.
10. Average order value per customer city (CTE for order totals → join customers → group).
11. Customers whose total spend (delivered+shipped) is above the average customer's total spend.
12. Chain three CTEs: (a) order totals, (b) per-customer spend, (c) assign a tier: `Gold` ≥ 300000, `Silver` ≥ 100000, else `Bronze`. Count customers in each tier.
13. Month-by-month revenue for 2025 **and** the month's share of the 2025 total (CTE + scalar subquery).
14. The best-selling product (by quantity) in each top-level-under-root category (Electronics, Home & Kitchen, Fashion) — try a CTE + `DISTINCT ON` or a correlated subquery.

## Recursive CTEs
15. Generate the numbers 1–20 with a recursive CTE.
16. Print the full path of every category, like `All Products > Electronics > Computers > Laptops`.
17. All categories **under** "Electronics" (any depth).
18. Revenue per *top-level* category (Electronics / Home & Kitchen / Fashion), counting products from all their sub-categories.
19. The whole org chart under the CEO with each person's **level** (CEO = 1).
20. Everyone who reports (directly or indirectly) to **Mukesh Arora**, and the total salary cost of his org.
21. The management chain *upwards* from intern **Shabana Azmi** to the CEO.
22. Generate every date in March 2025 and show the number of orders on each day (including days with 0). (Bonus: do it with `generate_series` too.)

Answers: [`solutions.sql`](solutions.sql)
