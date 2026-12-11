-- Module 09: Transactions, concurrency & locking (BEGIN/COMMIT/ROLLBACK, SAVEPOINT, isolation, FOR UPDATE)
-- Database: sql_transactions  (a tiny bank)
\set ON_ERROR_STOP on
SET client_min_messages = warning;
DROP DATABASE IF EXISTS sql_transactions WITH (FORCE);
CREATE DATABASE sql_transactions;
\c sql_transactions
SET client_min_messages = warning;

CREATE TABLE accounts (
    account_id   SERIAL PRIMARY KEY,
    holder       TEXT NOT NULL,
    branch       TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK (account_type IN ('savings','current')),
    balance      NUMERIC(12,2) NOT NULL CHECK (balance >= 0),
    opened_on    DATE NOT NULL
);
INSERT INTO accounts (holder, branch, account_type, balance, opened_on)
SELECT name,
       (ARRAY['Andheri','Connaught Place','Koramangala','T Nagar','Salt Lake'])[1 + n % 5],
       CASE WHEN n % 4 = 0 THEN 'current' ELSE 'savings' END,
       1000 + (n * 7919) % 250000,
       DATE '2019-01-01' + (n * 61)::int
FROM unnest(ARRAY[
 'Aakash Ambani','Bela Birla','Cyrus Mistry','Dhanraj Pillay','Eshwar Murthy','Falguni Nayar','Gita Gopinath','Harsh Mariwala',
 'Ishaan Godrej','Juhi Chawla','Kiran Mazumdar','Lakshmi Mittal','Mira Nair','Nandan Nilekani','Onkar Kanwar','Pankaj Patel',
 'Radhakishan Damani','Savitri Jindal','Tulsi Tanti','Uday Kotak','Vineeta Singh','Wipro Premji','Yash Birla','Zerodha Kamath',
 'Ananya Birla','Byju Raveendran','Cyrus Poonawalla','Deepinder Goyal','Ekta Kapoor','Faisal Farooqui'
]) WITH ORDINALITY AS t(name, n);

CREATE TABLE transfers (
    transfer_id   SERIAL PRIMARY KEY,
    from_account  INT NOT NULL REFERENCES accounts(account_id),
    to_account    INT NOT NULL REFERENCES accounts(account_id),
    amount        NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    note          TEXT,
    CHECK (from_account <> to_account)
);
INSERT INTO transfers (from_account, to_account, amount, created_at, note)
SELECT 1 + (g * 7) % 30, 1 + (g * 7 + 1 + g % 28) % 30, 100 + (g * 337) % 9900,
       TIMESTAMPTZ '2025-01-01 10:00+05:30' + g * INTERVAL '37 hours',
       (ARRAY['rent','groceries','salary','gift','loan repayment','dinner'])[1 + g % 6]
FROM generate_series(1, 80) g;

-- An audit trail you will write to inside transactions
CREATE TABLE audit_log (
    log_id     SERIAL PRIMARY KEY,
    logged_at  TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    message    TEXT NOT NULL
);
