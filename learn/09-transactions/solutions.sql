-- Solutions: 09 Transactions  (database: sql_transactions)
-- The two-session exercises (6-14) are described in comments; run those by hand in two windows.
\c sql_transactions

-- 1
BEGIN;
UPDATE accounts SET balance = balance - 2000 WHERE account_id = 1;
UPDATE accounts SET balance = balance + 2000 WHERE account_id = 2;
INSERT INTO transfers (from_account, to_account, amount, note) VALUES (1, 2, 2000, 'exercise 1');
COMMIT;
SELECT account_id, balance FROM accounts WHERE account_id IN (1, 2);

-- 2
BEGIN;
UPDATE accounts SET balance = balance - 2000 WHERE account_id = 1;
UPDATE accounts SET balance = balance + 2000 WHERE account_id = 2;
ROLLBACK;
SELECT account_id, balance FROM accounts WHERE account_id IN (1, 2);

-- 3  (error: new row violates check constraint "accounts_balance_check")
-- After an error the transaction is ABORTED: every further statement fails with
-- "current transaction is aborted, commands ignored until end of transaction block".
-- The only way out is ROLLBACK (or ROLLBACK TO a savepoint).
--   BEGIN;
--   UPDATE accounts SET balance = balance - 99999999 WHERE account_id = 3;
--   SELECT 1;   -- fails
--   ROLLBACK;

-- 4  (only the first audit row survives)
--   BEGIN;
--   INSERT INTO audit_log (message) VALUES ('before savepoint');
--   SAVEPOINT sp1;
--   UPDATE accounts SET balance = -1 WHERE account_id = 3;   -- fails
--   ROLLBACK TO SAVEPOINT sp1;
--   INSERT INTO audit_log (message) VALUES ('after rollback to savepoint');
--   COMMIT;
--   SELECT * FROM audit_log;

-- 5  money is only moved, never created or destroyed -> the total is an invariant
SELECT SUM(balance) AS bank_total FROM accounts;

-- 6  No. PostgreSQL never shows uncommitted data (no dirty reads at any level).
-- 7  Yes: in READ COMMITTED each statement sees the latest committed data.
-- 8  No: REPEATABLE READ keeps one snapshot for the whole transaction.
-- 9  The second commit overwrites the first ("lost update"): one +100 disappears.
--    balance = balance + 100 re-reads the row after waiting for the other's lock, so both apply.
-- 10 ERROR: could not serialize access due to concurrent update  -> the app should retry the transaction.
-- 11 B waits (blocks) until A commits/rolls back.
-- 12 NOWAIT errors immediately instead of waiting; SKIP LOCKED skips locked rows (great for job queues).
-- 13 PostgreSQL detects the deadlock after ~1s and aborts one transaction. Avoid by locking rows in a consistent order.
-- 14
SELECT pid, state, wait_event_type, wait_event, left(query, 60) AS query
FROM pg_stat_activity WHERE datname = current_database();
SELECT locktype, relation::regclass, mode, granted, pid FROM pg_locks WHERE NOT granted;

-- 15
CREATE OR REPLACE FUNCTION transfer(p_from INT, p_to INT, p_amount NUMERIC)
RETURNS INT
LANGUAGE plpgsql AS $$
DECLARE
    v_balance NUMERIC;
    v_id      INT;
BEGIN
    IF p_amount <= 0 THEN
        RAISE EXCEPTION 'Amount must be positive (got %)', p_amount;
    END IF;

    -- lock both rows in a consistent order to avoid deadlocks
    PERFORM 1 FROM accounts WHERE account_id IN (p_from, p_to) ORDER BY account_id FOR UPDATE;

    SELECT balance INTO v_balance FROM accounts WHERE account_id = p_from;
    IF v_balance IS NULL THEN
        RAISE EXCEPTION 'Account % not found', p_from;
    ELSIF v_balance < p_amount THEN
        RAISE EXCEPTION 'Insufficient funds in account %: balance %, needed %', p_from, v_balance, p_amount;
    END IF;

    UPDATE accounts SET balance = balance - p_amount WHERE account_id = p_from;
    UPDATE accounts SET balance = balance + p_amount WHERE account_id = p_to;
    INSERT INTO transfers (from_account, to_account, amount, note)
    VALUES (p_from, p_to, p_amount, 'via transfer()') RETURNING transfer_id INTO v_id;
    INSERT INTO audit_log (message) VALUES (format('transfer %s: %s -> %s, %s', v_id, p_from, p_to, p_amount));
    RETURN v_id;
END $$;

SELECT transfer(10, 11, 250);
SELECT transfer(12, 13, 1000);
-- SELECT transfer(14, 15, 99999999);   -- raises "Insufficient funds ..."
SELECT * FROM audit_log;

-- 16
SELECT a.account_id,
       COALESCE(SUM(CASE WHEN t.to_account = a.account_id THEN t.amount END), 0)
     - COALESCE(SUM(CASE WHEN t.from_account = a.account_id THEN t.amount END), 0) AS net_from_transfers,
       a.balance
FROM accounts a
LEFT JOIN transfers t ON a.account_id IN (t.from_account, t.to_account)
GROUP BY a.account_id ORDER BY a.account_id;
