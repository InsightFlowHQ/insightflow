# 09 · Transactions, Concurrency & Locking

**Database:** `sql_transactions` (a tiny bank)  
**Tables:** `accounts` (30), `transfers` (80), `audit_log` (empty)  
**Topics:** ACID, BEGIN / COMMIT / ROLLBACK, SAVEPOINT, what happens on errors, isolation levels, row locks (`SELECT … FOR UPDATE`), deadlocks, writing a safe money-transfer

> Several exercises need **two sessions at once**. Open two SQL Shell (psql) windows (or two pgAdmin Query Tool tabs), both connected to `sql_transactions`. They're called **A** and **B** below.  
> pgAdmin tip: the Query Tool auto-commits by default — use explicit `BEGIN;` … `COMMIT;`.

## The basics
1. Move ₹2,000 from account 1 to account 2 inside a transaction (two UPDATEs + insert into `transfers`), then `COMMIT`. Check both balances.
2. Do the same but `ROLLBACK` at the end. Confirm nothing changed.
3. Inside a transaction, try to move more money than account 3 has. What error do you get (hint: the CHECK on balance)? What state is the transaction in now? Try running a SELECT — what happens? How do you get out?
4. Use a `SAVEPOINT`: insert an audit_log row, set a savepoint, do a failing update, `ROLLBACK TO SAVEPOINT`, then commit. Which rows survived?
5. Check the bank's total money (`SUM(balance)`) before and after several transfers — it should never change. Why is that a great test?

## Seeing other sessions (isolation)
6. **Dirty reads?** In A: `BEGIN; UPDATE accounts SET balance = balance + 1000000 WHERE account_id = 4;` (don't commit). In B: read account 4. Does B see the million? Now A: `ROLLBACK`.
7. **Non-repeatable read** under `READ COMMITTED` (the default): A: `BEGIN; SELECT balance FROM accounts WHERE account_id = 5;` → B: update account 5 and commit → A: run the SELECT again. Different?
8. Repeat #7 with A using `BEGIN ISOLATION LEVEL REPEATABLE READ;`. What does A see now?
9. **Lost update:** both A and B `BEGIN`, both read account 6's balance, both set it to "the value they read + 100" using a literal number, both commit. What's the final balance? How does `SET balance = balance + 100` avoid this?
10. Under `REPEATABLE READ`, have A and B both update the same row. What error does the second one get? What should an application do when it sees that error?

## Locks
11. A: `BEGIN; SELECT * FROM accounts WHERE account_id = 7 FOR UPDATE;` → B: try to UPDATE account 7. What happens? Now A: `COMMIT`.
12. Same as #11 but B uses `SELECT … FOR UPDATE NOWAIT`, then `SKIP LOCKED`. What's each one for?
13. **Deadlock:** A locks account 8 then tries 9; B locks 9 then tries 8. What does PostgreSQL do? How would you avoid it? (hint: always lock in id order)
14. Look at current locks while A is holding one: `SELECT * FROM pg_locks WHERE NOT granted;` and `pg_stat_activity`.

## Put it together
15. Write a function `transfer(from_id, to_id, amount)` (PL/pgSQL) that: locks both rows in id order, checks the balance, moves the money, writes a `transfers` row and an `audit_log` row, and raises a clear error if funds are insufficient. Call it a few times, including one failing call.
16. Using `transfers`, recompute what each account's balance "should" be if every account started at 0 and compare (just for practice — the starting balances aren't in transfers, so it won't match. Why is a ledger table still valuable?)

Answers: [`solutions.sql`](solutions.sql) (single-session parts) — re-run `setup.sql` to reset balances.
