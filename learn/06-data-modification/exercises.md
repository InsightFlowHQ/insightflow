# 06 · Changing Data (DML)

**Database:** `sql_dml` (warehouse inventory)  
**Tables:** `suppliers` (10), `products` (30), `stock_movements` (60), `price_list_staging` (30), `archived_movements` (empty)  
**Topics:** INSERT (single, multi-row, INSERT … SELECT), UPDATE (incl. UPDATE … FROM), DELETE (incl. DELETE … USING), RETURNING, `INSERT … ON CONFLICT` (upsert), `MERGE`, safe habits with transactions

> 💡 You'll be changing data here. Two safety nets:
> - wrap experiments in `BEGIN; … ROLLBACK;` to undo them
> - re-run `setup.sql` to reset the whole database

## INSERT
1. Add a new supplier "Chennai Metals" from India.
2. Add three products in one INSERT statement.
3. Insert a product and get its new `product_id` back using `RETURNING`.
4. Try inserting a product with a negative price. What error do you get and why?
5. Copy all movements from before July 2025 into `archived_movements` (INSERT … SELECT).

## UPDATE
6. Increase the price of all **Spices** by 5%.
7. Set `stock = 0` for every product with negative stock (there are none yet — make one first!).
8. Mark supplier "Milano Design" active again and return the updated row.
9. Recalculate each product's `stock` as its current stock + the sum of its movements (UPDATE … FROM a subquery).
10. Set `updated_at = now()` on every row you changed in #6 (do it in the same statement next time!).

## DELETE
11. Delete all `damaged` movements and show how many rows were removed (`RETURNING`).
12. Delete movements that were already copied into `archived_movements` (DELETE … USING).
13. Try deleting a supplier that still has products. What happens? How would you handle it?

## UPSERT & MERGE
14. Upsert the staging price list into `products`: existing SKUs get the new price, new SKUs get inserted (`INSERT … ON CONFLICT (sku) DO UPDATE`). New items should get `stock = 0`.
15. Reset (re-run setup.sql), then do the same as #14 using `MERGE`.
16. Using `MERGE`, also **delete** products from the Decor category that are *not* in the staging list. (Hint: `WHEN NOT MATCHED BY SOURCE` — PostgreSQL 17+.)

## Safe habits
17. Start a transaction, delete **every** product movement, check the count, then `ROLLBACK`. Check again.
18. Write the UPDATE for "give every Tools product a 10% discount" — but first write it as a SELECT to preview which rows will change.

Answers: [`solutions.sql`](solutions.sql) — run them one at a time and **re-run setup.sql** afterwards.
