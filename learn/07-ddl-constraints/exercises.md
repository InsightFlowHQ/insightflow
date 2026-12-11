# 07 · Table Design, DDL & Constraints

**Database:** `sql_ddl` (a library)  
**Tables:** `members` (35), `books` (32), `loans` (60)  
**Topics:** data types, CREATE/ALTER/DROP TABLE, PRIMARY KEY, FOREIGN KEY, UNIQUE, NOT NULL, CHECK, DEFAULT, identity columns, changing column types, finding & fixing data that breaks constraints

The tables were created with **no constraints at all**, and bad data crept in: duplicate ids, duplicate emails/ISBNs, impossible dates, negative ages, loans pointing at members/books that don't exist… Your job is to **find** the problems, **fix** them, then **lock the tables down** so it can't happen again.

Inspect a table's structure with `\d members` in psql (or the Properties panel in pgAdmin).

## Find the problems
1. Find duplicate `member_id`s.
2. Find duplicate emails (case-insensitive!).
3. Find members with a missing email or an age outside 0–120.
4. Find `joined_on` values that are not valid dates (hint: try casting, or use a regex `~ '^\d{4}-\d{2}-\d{2}$'` and then think about Feb 30).
5. Find books with duplicate ISBNs, a NULL ISBN, a future `published` year, or negative copies.
6. Find loans whose member or book doesn't exist (orphans).
7. Find loans returned before they were loaned, or with no loan date.

## Fix the data
8. Give the duplicate member (the second id 10) a new unique id.
9. Clean member 33: trim/collapse spaces, title-case the name (`initcap`), lower-case the email, strip non-digits from the phone.
10. Decide what to do with each remaining bad row (delete it, or fix it) and do it.

## Add constraints
11. Add a PRIMARY KEY to `members`, `books` and `loans`.
12. Make `members.email` NOT NULL and UNIQUE. Bonus: unique **case-insensitively** (`CREATE UNIQUE INDEX … ON members (lower(email))`).
13. Add `CHECK (age BETWEEN 0 AND 120)` and `CHECK (copies >= 0)`.
14. Convert `members.joined_on` from TEXT to DATE (`ALTER COLUMN … TYPE date USING joined_on::date`).
15. Add foreign keys from `loans` to `members` and `books`. Choose an `ON DELETE` behaviour and explain why.
16. Add `CHECK (returned_on IS NULL OR returned_on >= loaned_on)` and make `loaned_on` NOT NULL with `DEFAULT CURRENT_DATE`.
17. Now try to insert some bad rows — each one should be rejected. Read the error messages.

## Build new tables
18. Create a `genres` table (`genre_id` as `GENERATED ALWAYS AS IDENTITY`, unique `name`), fill it from the distinct `books.genre` values, add `books.genre_id`, populate it, add the FK, and drop the old `genre` text column.
19. Create a `reservations` table: a member can reserve a book; one active reservation per (member, book); status must be one of `'waiting','ready','collected','cancelled'`; `created_at` defaults to now().
20. Add a generated column `loans.days_out` = `returned_on - loaned_on` (`GENERATED ALWAYS AS (...) STORED`).
21. Rename `members.full_name` to `name`, then rename it back. Add a column `is_blocked BOOLEAN NOT NULL DEFAULT false`.

Answers: [`solutions.sql`](solutions.sql) — re-run `setup.sql` any time to start over.
