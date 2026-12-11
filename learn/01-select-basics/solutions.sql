-- Solutions: 01 SELECT basics  (database: sql_basics)
\c sql_basics

-- 1
SELECT * FROM employees;
-- 2
SELECT first_name, last_name, salary FROM employees;
-- 3
SELECT first_name || ' ' || last_name AS full_name FROM employees;
-- 4
SELECT DISTINCT department FROM employees ORDER BY department;
-- 5
SELECT COUNT(DISTINCT city) AS cities FROM employees;

-- 6
SELECT * FROM employees WHERE department = 'Engineering';
-- 7
SELECT * FROM employees WHERE salary > 100000;
-- 8 (parentheses matter: AND binds tighter than OR)
SELECT * FROM employees
WHERE (department = 'Sales' OR department = 'Marketing') AND salary < 70000;
-- 9
SELECT * FROM employees WHERE city IN ('Mumbai', 'Delhi', 'Pune');
-- 10
SELECT * FROM employees WHERE hire_date BETWEEN '2021-01-01' AND '2021-12-31';
-- 11
SELECT * FROM employees WHERE last_name LIKE 'K%';
-- 12
SELECT * FROM employees WHERE job_title ILIKE '%engineer%';
-- 13 (never use "= NULL")
SELECT * FROM employees WHERE email IS NULL;
-- 14
SELECT * FROM employees WHERE bonus_pct IS NOT NULL;
-- 15
SELECT * FROM employees WHERE department <> 'Engineering' AND city <> 'Remote';

-- 16
SELECT * FROM employees ORDER BY salary DESC;
-- 17
SELECT * FROM employees ORDER BY hire_date DESC LIMIT 5;
-- 18
SELECT * FROM employees ORDER BY salary DESC LIMIT 5 OFFSET 2;
-- 19
SELECT department, first_name, last_name, salary
FROM employees ORDER BY department ASC, salary DESC;

-- 20
SELECT first_name, last_name, salary, ROUND(salary / 12, 2) AS monthly_salary FROM employees;
-- 21
SELECT first_name, last_name, salary,
       COALESCE(salary * bonus_pct / 100, 0) AS bonus_amount
FROM employees;
-- 22
SELECT first_name, last_name, salary,
       CASE WHEN salary >= 120000 THEN 'Senior'
            WHEN salary >= 70000  THEN 'Mid'
            ELSE 'Junior' END AS band
FROM employees;
-- 23
SELECT
    first_name,
    last_name,
    hire_date,
    EXTRACT(YEAR FROM AGE(CURRENT_DATE, hire_date))::int || ' years' AS worked
FROM employees
ORDER BY EXTRACT(YEAR FROM AGE(CURRENT_DATE, hire_date)) DESC;

-- 24
SELECT * FROM products WHERE stock_qty = 0 AND NOT is_discontinued;
-- 25
SELECT * FROM products
WHERE category = 'Electronics' AND price BETWEEN 1000 AND 5000 ORDER BY price;
-- 26
SELECT * FROM products WHERE rating IS NULL;
-- 27
SELECT name, rating FROM products ORDER BY rating DESC NULLS LAST LIMIT 5;
-- 28
SELECT name, price, stock_qty, price * stock_qty AS stock_value
FROM products ORDER BY stock_value DESC;
-- 29
SELECT name FROM products WHERE name ~ '[0-9]';
-- 30
SELECT brand, COUNT(DISTINCT category) AS categories
FROM products GROUP BY brand HAVING COUNT(DISTINCT category) > 1;
