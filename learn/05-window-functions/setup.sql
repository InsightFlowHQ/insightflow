-- Module 05: Window functions (ROW_NUMBER, RANK, LAG/LEAD, running totals, moving averages, NTILE)
-- Database: sql_window_functions
\set ON_ERROR_STOP on
SET client_min_messages = warning;
DROP DATABASE IF EXISTS sql_window_functions WITH (FORCE);
CREATE DATABASE sql_window_functions;
\c sql_window_functions
SET client_min_messages = warning;

-- Daily closing prices for 5 made-up tickers, Q1 2025 trading days (~62 days each)
CREATE TABLE stock_prices (
    ticker      TEXT NOT NULL,
    trade_date  DATE NOT NULL,
    close_price NUMERIC(10,2) NOT NULL,
    volume      INT NOT NULL,
    PRIMARY KEY (ticker, trade_date)
);
INSERT INTO stock_prices
SELECT t.ticker,
       d::date,
       ROUND((t.base + t.trend * (d::date - DATE '2025-01-01')
              + t.amp * sin((d::date - DATE '2025-01-01') / 4.0 + t.n))::numeric, 2),
       100000 + ((d::date - DATE '2025-01-01') * t.n * 7919) % 90000
FROM (VALUES ('ACME',1,1500,2.0,40),('GLOBX',2,820,-1.5,25),('INITECH',3,310,0.6,18),
             ('UMBRL',4,2400,3.5,90),('WAYNE',5,1180,-0.4,55)) AS t(ticker, n, base, trend, amp)
CROSS JOIN generate_series(DATE '2025-01-01', DATE '2025-03-31', INTERVAL '1 day') d
WHERE EXTRACT(ISODOW FROM d) < 6;

-- Monthly revenue for 6 stores over 24 months
CREATE TABLE store_monthly_revenue (
    store     TEXT NOT NULL,
    city      TEXT NOT NULL,
    month     DATE NOT NULL,
    revenue   NUMERIC(12,2) NOT NULL,
    PRIMARY KEY (store, month)
);
INSERT INTO store_monthly_revenue
SELECT s.store, s.city, m::date,
       50000 + s.n * 6000 + (m::date - DATE '2024-01-01') / 30 * 900
       + ((s.n * EXTRACT(MONTH FROM m)::int * 37) % 20) * 1000
       + CASE WHEN EXTRACT(MONTH FROM m) IN (10, 11, 12) THEN 25000 ELSE 0 END
FROM (VALUES ('Store A','Mumbai',1),('Store B','Delhi',2),('Store C','Bengaluru',3),
             ('Store D','Mumbai',4),('Store E','Chennai',5),('Store F','Delhi',6)) AS s(store, city, n)
CROSS JOIN generate_series(DATE '2024-01-01', DATE '2025-12-01', INTERVAL '1 month') m;

-- Exam scores: 40 students x 3 subjects (ties on purpose, for RANK vs DENSE_RANK)
CREATE TABLE exam_scores (
    student   TEXT NOT NULL,
    class     TEXT NOT NULL,
    subject   TEXT NOT NULL,
    score     INT NOT NULL,
    PRIMARY KEY (student, subject)
);
INSERT INTO exam_scores
SELECT name, (ARRAY['10-A','10-B','10-C'])[1 + n % 3], subj,
       40 + ((n * 17 + sn * 29) % 61) - ((n * 17 + sn * 29) % 61) % 5
FROM unnest(ARRAY[
 'Aarohi','Bhuvan','Charvi','Daksh','Eva','Faizan','Gia','Hriday','Inaaya','Jai',
 'Kashvi','Laksh','Mishka','Nakul','Oviya','Pranav','Ruhi','Samar','Tanya','Uday',
 'Vanya','Wazir','Yashvi','Zayan','Amaira','Bodhi','Chahat','Darsh','Elina','Fateh',
 'Gauri','Hiten','Ishita','Jivin','Kyra','Lohit','Manya','Nirvaan','Pihu','Rishaan'
]) WITH ORDINALITY AS st(name, n)
CROSS JOIN unnest(ARRAY['Maths','Science','English']) WITH ORDINALITY AS su(subj, sn);
