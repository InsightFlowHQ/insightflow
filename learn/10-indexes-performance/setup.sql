-- Module 10: Indexes & query performance (EXPLAIN ANALYZE, B-tree, composite, partial, expression indexes)
-- Database: sql_performance  -- BIG tables on purpose: 5,000 customers and 300,000 orders (takes a few seconds)
\set ON_ERROR_STOP on
SET client_min_messages = warning;
DROP DATABASE IF EXISTS sql_performance WITH (FORCE);
CREATE DATABASE sql_performance;
\c sql_performance
SET client_min_messages = warning;

-- Only primary keys exist. No other indexes - adding them is your job.
CREATE TABLE customers (
    customer_id  INT PRIMARY KEY,
    email        TEXT NOT NULL,
    full_name    TEXT NOT NULL,
    country      TEXT NOT NULL,
    signup_at    TIMESTAMPTZ NOT NULL,
    is_active    BOOLEAN NOT NULL
);
INSERT INTO customers
SELECT g,
       'user' || g || '@' || (ARRAY['gmail.com','yahoo.com','outlook.com','proton.me'])[1 + g % 4],
       'Customer ' || g,
       (ARRAY['IN','IN','IN','US','UK','DE','SG','AE','IN','CA'])[1 + (g * 7) % 10],
       TIMESTAMPTZ '2020-01-01' + (g * 15731 % 2000) * INTERVAL '1 day',
       g % 10 <> 0
FROM generate_series(1, 5000) g;

CREATE TABLE orders (
    order_id     BIGINT PRIMARY KEY,
    customer_id  INT NOT NULL REFERENCES customers(customer_id),
    status       TEXT NOT NULL,
    amount       NUMERIC(10,2) NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL,
    coupon_code  TEXT
);
INSERT INTO orders
SELECT g,
       1 + (g * 2654435761) % 5000,
       CASE WHEN g % 50 = 0 THEN 'pending' WHEN g % 17 = 0 THEN 'cancelled'
            WHEN g % 23 = 0 THEN 'refunded' ELSE 'completed' END,
       ROUND((100 + (g * 7919) % 49900) / 10.0, 2),
       TIMESTAMPTZ '2022-01-01' + (g * 104729 % (3 * 365 * 24 * 60)) * INTERVAL '1 minute',
       CASE WHEN g % 13 = 0 THEN 'SAVE' || (g % 5 + 1) * 10 END
FROM generate_series(1::bigint, 300000) g;   -- bigint: g * 104729 overflows int

ANALYZE customers;
ANALYZE orders;
