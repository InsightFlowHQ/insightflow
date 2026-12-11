-- Solutions: 05 Window functions  (database: sql_window_functions)
\c sql_window_functions

-- 1
SELECT student, class, subject, score,
       ROUND(AVG(score) OVER (PARTITION BY class), 1) AS class_avg
FROM exam_scores;
-- 2
SELECT subject, student, score,
       ROW_NUMBER() OVER w AS row_num,
       RANK()       OVER w AS rnk,
       DENSE_RANK() OVER w AS dense_rnk
FROM exam_scores
WINDOW w AS (PARTITION BY subject ORDER BY score DESC)
ORDER BY subject, score DESC;
-- 3
SELECT * FROM (
    SELECT subject, student, score, RANK() OVER (PARTITION BY subject ORDER BY score DESC) AS rnk
    FROM exam_scores
) t WHERE rnk <= 3 ORDER BY subject, rnk;
-- 4
SELECT student, SUM(score) AS total,
       RANK() OVER (ORDER BY SUM(score) DESC) AS overall_rank
FROM exam_scores GROUP BY student ORDER BY overall_rank;
-- 5
SELECT student, SUM(score) AS total, NTILE(4) OVER (ORDER BY SUM(score) DESC) AS quartile
FROM exam_scores GROUP BY student;
-- 6
SELECT subject, student, score,
       ROUND((PERCENT_RANK() OVER (PARTITION BY subject ORDER BY score))::numeric, 2) AS pct_rank,
       ROUND((CUME_DIST()    OVER (PARTITION BY subject ORDER BY score))::numeric, 2) AS cume_dist
FROM exam_scores;
-- 7
SELECT subject, student, score,
       MAX(score) OVER (PARTITION BY subject) - score AS behind_top
FROM exam_scores;

-- 8
SELECT ticker, trade_date, close_price,
       LAG(close_price) OVER (PARTITION BY ticker ORDER BY trade_date) AS prev_close
FROM stock_prices;
-- 9
SELECT ticker, trade_date, close_price,
       close_price - LAG(close_price) OVER w AS change,
       ROUND(100 * (close_price / LAG(close_price) OVER w - 1), 2) AS pct_change
FROM stock_prices
WINDOW w AS (PARTITION BY ticker ORDER BY trade_date);
-- 10
WITH d AS (
    SELECT ticker, trade_date,
           100 * (close_price / LAG(close_price) OVER (PARTITION BY ticker ORDER BY trade_date) - 1) AS pct
    FROM stock_prices
)
SELECT DISTINCT ON (ticker) ticker, trade_date, ROUND(pct, 2) AS best_day_pct
FROM d WHERE pct IS NOT NULL ORDER BY ticker, pct DESC;
-- 11
SELECT ticker, trade_date, close_price FROM (
    SELECT *, LAG(close_price, 1) OVER w AS p1, LAG(close_price, 2) OVER w AS p2, LAG(close_price, 3) OVER w AS p3
    FROM stock_prices WINDOW w AS (PARTITION BY ticker ORDER BY trade_date)
) t
WHERE close_price > p1 AND p1 > p2 AND p2 > p3;
-- 12 (LAST_VALUE needs the frame to reach the end of the partition)
SELECT DISTINCT ticker,
       FIRST_VALUE(close_price) OVER w AS first_close,
       LAST_VALUE(close_price)  OVER w AS last_close,
       ROUND(100 * (LAST_VALUE(close_price) OVER w / FIRST_VALUE(close_price) OVER w - 1), 2) AS q1_pct
FROM stock_prices
WINDOW w AS (PARTITION BY ticker ORDER BY trade_date ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING);

-- 13
SELECT ticker, trade_date, close_price,
       ROUND(AVG(close_price) OVER (PARTITION BY ticker ORDER BY trade_date
                                    ROWS BETWEEN 4 PRECEDING AND CURRENT ROW), 2) AS ma_5
FROM stock_prices;
-- 14
SELECT store, month, revenue,
       SUM(revenue) OVER (PARTITION BY store ORDER BY month) AS running_total
FROM store_monthly_revenue;
-- 15
SELECT store, month, revenue,
       SUM(revenue) OVER (PARTITION BY store, EXTRACT(YEAR FROM month) ORDER BY month) AS ytd
FROM store_monthly_revenue;
-- 16
SELECT store, month, revenue,
       ROUND(100 * (revenue / LAG(revenue) OVER (PARTITION BY store ORDER BY month) - 1), 1) AS mom_pct
FROM store_monthly_revenue;
-- 17
SELECT store, month, revenue,
       LAG(revenue, 12) OVER (PARTITION BY store ORDER BY month) AS last_year,
       ROUND(100 * (revenue / LAG(revenue, 12) OVER (PARTITION BY store ORDER BY month) - 1), 1) AS yoy_pct
FROM store_monthly_revenue ORDER BY store, month;
-- 18
SELECT city, month, store, revenue,
       ROUND(100 * revenue / SUM(revenue) OVER (PARTITION BY city, month), 1) AS city_share_pct
FROM store_monthly_revenue ORDER BY city, month, store;
-- 19
WITH r AS (
    SELECT month, store, revenue, RANK() OVER (PARTITION BY month ORDER BY revenue DESC) AS rnk
    FROM store_monthly_revenue
)
SELECT month, store, revenue FROM r WHERE rnk = 1 ORDER BY month;
-- 20
SELECT store, month, revenue, SUM(revenue) OVER w AS rolling_3m
FROM store_monthly_revenue
WINDOW w AS (PARTITION BY store ORDER BY month ROWS BETWEEN 2 PRECEDING AND CURRENT ROW);

-- 21 gaps & islands: up-days that share the same (row_number - up_row_number) belong to one streak
WITH d AS (
    SELECT ticker, trade_date,
           close_price > LAG(close_price) OVER (PARTITION BY ticker ORDER BY trade_date) AS up
    FROM stock_prices
), g AS (
    SELECT ticker, trade_date, up,
           ROW_NUMBER() OVER (PARTITION BY ticker ORDER BY trade_date)
         - ROW_NUMBER() OVER (PARTITION BY ticker, up ORDER BY trade_date) AS grp
    FROM d
), streaks AS (
    SELECT ticker, MIN(trade_date) AS from_date, MAX(trade_date) AS to_date, COUNT(*) AS days
    FROM g WHERE up GROUP BY ticker, grp
)
SELECT DISTINCT ON (ticker) * FROM streaks ORDER BY ticker, days DESC;
-- 22
WITH p AS (
    SELECT ticker, trade_date, close_price,
           MAX(close_price) OVER (PARTITION BY ticker ORDER BY trade_date ROWS UNBOUNDED PRECEDING) AS peak
    FROM stock_prices
)
SELECT ticker, ROUND(MIN(100 * (close_price / peak - 1)), 2) AS max_drawdown_pct
FROM p GROUP BY ticker;
