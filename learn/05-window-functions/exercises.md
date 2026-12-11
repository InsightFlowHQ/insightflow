# 05 · Window Functions

**Database:** `sql_window_functions`  
**Tables:** `stock_prices` (~310: 5 tickers × Q1-2025 trading days), `store_monthly_revenue` (144: 6 stores × 24 months), `exam_scores` (120: 40 students × 3 subjects)  
**Topics:** `OVER()`, `PARTITION BY`, `ORDER BY` in windows, ROW_NUMBER / RANK / DENSE_RANK / NTILE, LAG / LEAD, FIRST_VALUE / LAST_VALUE, running totals, moving averages, frames (`ROWS BETWEEN`), `WINDOW` clause

## Ranking (exam_scores)
1. Show every score with the class average next to it (`AVG(score) OVER (PARTITION BY class)`).
2. Rank students within each subject by score using `ROW_NUMBER`, `RANK` and `DENSE_RANK` side by side. Look at the ties — what's the difference?
3. Top 3 students in each subject (ties included).
4. Each student's total score across subjects and their overall rank.
5. Split students into 4 quartiles by total score (`NTILE(4)`).
6. Each score as a percentile within its subject (`PERCENT_RANK` or `CUME_DIST`).
7. How far each score is from the subject's top score.

## LAG / LEAD (stock_prices)
8. For each ticker and day, show the previous day's close (`LAG`).
9. Daily change and daily % change per ticker.
10. The single biggest one-day % gain for each ticker.
11. Days where a ticker closed higher than the previous **3** days in a row.
12. For each ticker, the first and last close of the quarter and the % change (`FIRST_VALUE`/`LAST_VALUE` — watch out for the default frame!).

## Running totals & moving averages
13. 5-day moving average of close per ticker (`ROWS BETWEEN 4 PRECEDING AND CURRENT ROW`).
14. Running total of revenue per store across all 24 months.
15. Year-to-date revenue per store (resets each January).
16. Month-over-month growth % per store.
17. Same month last year comparison (`LAG(revenue, 12)`) and year-over-year growth %.
18. Each store's share of total revenue **for its city** each month.
19. For each month, which store was #1? (rank inside a CTE, then filter)
20. The 3-month rolling sum per store, defined with a named `WINDOW w AS (...)`.

## Challenge
21. **Gaps & islands:** for each ticker, find the longest streak of consecutive up-days.
22. Max drawdown per ticker: the biggest drop from a running peak (`MAX(close) OVER (... ROWS UNBOUNDED PRECEDING)`).

Answers: [`solutions.sql`](solutions.sql)
