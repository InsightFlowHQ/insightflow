# 01 · SELECT Basics

**Database:** `sql_basics`  
**Tables:** `employees` (40 rows), `products` (30 rows)  
**Topics:** SELECT, column aliases, WHERE, AND/OR/NOT, IN, BETWEEN, LIKE/ILIKE, IS NULL, ORDER BY, LIMIT/OFFSET, DISTINCT, CASE, simple calculations

Connect: `\c sql_basics` in psql, or pick the database in pgAdmin's Query Tool.

## Warm-up
1. Show every column and row of `employees`.
2. Show only `first_name`, `last_name` and `salary` of every employee.
3. Show each employee's full name as one column called `full_name` (hint: `||`).
4. List all distinct departments.
5. How many distinct cities do employees live in? (one number)

## Filtering
6. Employees in the **Engineering** department.
7. Employees earning **more than 100,000**.
8. Employees in **Sales** *or* **Marketing** who earn less than 70,000.
9. Employees whose city is Mumbai, Delhi or Pune (use `IN`).
10. Employees hired during **2021** (use `BETWEEN`).
11. Employees whose last name starts with **"K"**.
12. Employees whose job title contains the word **"engineer"** in any letter case.
13. Employees who have **no email** on file.
14. Employees who **do** get a bonus (bonus_pct is not NULL).
15. Everyone who is **not** in Engineering and **not** Remote.

## Sorting & limiting
16. All employees sorted by salary, highest first.
17. The 5 most recently hired employees.
18. The 3rd to 7th highest paid employees (use `OFFSET`).
19. Employees sorted by department (A→Z), then salary (high→low) inside each department.

## Calculations & CASE
20. Show each employee's name, salary, and `monthly_salary` (salary / 12, rounded to 2 decimals).
21. Show name, salary and bonus amount (`salary * bonus_pct / 100`). Employees with no bonus should show **0**, not NULL (hint: `COALESCE`).
22. Label each employee as `'Senior'` (salary ≥ 120000), `'Mid'` (70000–119999) or `'Junior'` (below 70000) in a column called `band`.
23. Show each employee's years at the company as of today (hint: `AGE()` / `EXTRACT`).

## Products table
24. Products that are out of stock (`stock_qty = 0`) but **not** discontinued.
25. Electronics products priced between 1,000 and 5,000, cheapest first.
26. Products that have no rating yet.
27. The top 5 highest-rated products (put NULL ratings last).
28. Show each product's name, price, and the value of its stock (`price * stock_qty`), biggest first.
29. Products whose name contains a number (hint: `~ '[0-9]'`).
30. Brands that sell in more than one category — try it with what you know so far, then come back after module 02 (GROUP BY).

Answers: [`solutions.sql`](solutions.sql) — try first, peek later!
