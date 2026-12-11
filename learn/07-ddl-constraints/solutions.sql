-- Solutions: 07 DDL & constraints  (database: sql_ddl)
-- Run top to bottom on a fresh setup. Re-run setup.sql to start over.
\c sql_ddl

-- 1
SELECT member_id, COUNT(*) FROM members GROUP BY member_id HAVING COUNT(*) > 1;
-- 2
SELECT lower(trim(email)) AS email, COUNT(*), array_agg(member_id)
FROM members WHERE email IS NOT NULL GROUP BY 1 HAVING COUNT(*) > 1;
-- 3
SELECT * FROM members WHERE email IS NULL OR age NOT BETWEEN 0 AND 120;
-- 4 (pg_input_is_valid is PostgreSQL 16+)
SELECT * FROM members WHERE NOT pg_input_is_valid(joined_on, 'date');
-- 5
SELECT * FROM books
WHERE isbn IS NULL OR published > EXTRACT(YEAR FROM CURRENT_DATE) OR copies < 0
   OR isbn IN (SELECT isbn FROM books GROUP BY isbn HAVING COUNT(*) > 1);
-- 6
SELECT l.* FROM loans l
LEFT JOIN members m ON m.member_id = l.member_id
LEFT JOIN books b   ON b.book_id = l.book_id
WHERE m.member_id IS NULL OR b.book_id IS NULL;
-- 7
SELECT * FROM loans WHERE loaned_on IS NULL OR returned_on < loaned_on;

-- 8 (ctid identifies the physical row when ids are duplicated)
UPDATE members SET member_id = 34
WHERE ctid = (SELECT ctid FROM members WHERE member_id = 10 AND full_name LIKE '%dup id%');
-- 9
UPDATE members
SET full_name = initcap(regexp_replace(trim(full_name), '\s+', ' ', 'g')),
    email     = lower(trim(email)),
    phone     = regexp_replace(phone, '\D', '', 'g'),
    age       = NULL
WHERE member_id = 33;
-- 10 (one reasonable set of decisions)
DELETE FROM members WHERE member_id IN (31, 32);              -- duplicate person / no email
UPDATE members SET joined_on = '2019-02-28', age = 75 WHERE member_id = 35;
DELETE FROM books WHERE book_id IN (31, 32);
DELETE FROM loans WHERE loan_id IN (56, 57, 59);
UPDATE loans SET returned_on = '2025-05-20' WHERE loan_id = 58;

-- 11
ALTER TABLE members ADD PRIMARY KEY (member_id);
ALTER TABLE books   ADD PRIMARY KEY (book_id);
ALTER TABLE loans   ADD PRIMARY KEY (loan_id);
-- 12
ALTER TABLE members ALTER COLUMN email SET NOT NULL;
ALTER TABLE members ADD CONSTRAINT members_email_key UNIQUE (email);
CREATE UNIQUE INDEX members_email_lower_idx ON members (lower(email));
ALTER TABLE books ALTER COLUMN isbn SET NOT NULL;
ALTER TABLE books ADD CONSTRAINT books_isbn_key UNIQUE (isbn);
-- 13
ALTER TABLE members ADD CONSTRAINT members_age_check CHECK (age BETWEEN 0 AND 120);
ALTER TABLE books   ADD CONSTRAINT books_copies_check CHECK (copies >= 0);
-- 14
ALTER TABLE members ALTER COLUMN joined_on TYPE date USING joined_on::date;
-- 15 (RESTRICT: you shouldn't be able to delete a member/book that has loan history)
ALTER TABLE loans ADD CONSTRAINT loans_member_fk FOREIGN KEY (member_id) REFERENCES members(member_id) ON DELETE RESTRICT;
ALTER TABLE loans ADD CONSTRAINT loans_book_fk   FOREIGN KEY (book_id)   REFERENCES books(book_id)     ON DELETE RESTRICT;
-- 16
ALTER TABLE loans ADD CONSTRAINT loans_dates_check CHECK (returned_on IS NULL OR returned_on >= loaned_on);
ALTER TABLE loans ALTER COLUMN loaned_on SET NOT NULL;
ALTER TABLE loans ALTER COLUMN loaned_on SET DEFAULT CURRENT_DATE;
-- 17 (each of these should fail - uncomment one at a time)
-- INSERT INTO members (member_id, full_name, email, age) VALUES (1, 'X', 'x@mail.com', 20);        -- duplicate PK
-- INSERT INTO members (member_id, full_name, email, age) VALUES (100, 'X', 'ANIL.MEHTA@mail.com', 20); -- email (case-insensitive)
-- INSERT INTO members (member_id, full_name, email, age) VALUES (101, 'X', 'y@mail.com', 200);     -- age check
-- INSERT INTO loans (loan_id, book_id, member_id) VALUES (500, 1, 999);                            -- FK

-- 18
CREATE TABLE genres (
    genre_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name     TEXT NOT NULL UNIQUE
);
INSERT INTO genres (name) SELECT DISTINCT genre FROM books ORDER BY genre;
ALTER TABLE books ADD COLUMN genre_id INT;
UPDATE books b SET genre_id = g.genre_id FROM genres g WHERE g.name = b.genre;
ALTER TABLE books ALTER COLUMN genre_id SET NOT NULL;
ALTER TABLE books ADD CONSTRAINT books_genre_fk FOREIGN KEY (genre_id) REFERENCES genres(genre_id);
ALTER TABLE books DROP COLUMN genre;
-- 19
CREATE TABLE reservations (
    reservation_id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    member_id      INT NOT NULL REFERENCES members(member_id),
    book_id        INT NOT NULL REFERENCES books(book_id),
    status         TEXT NOT NULL DEFAULT 'waiting'
                   CHECK (status IN ('waiting','ready','collected','cancelled')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- "one ACTIVE reservation" = a partial unique index
CREATE UNIQUE INDEX one_active_reservation
    ON reservations (member_id, book_id) WHERE status IN ('waiting','ready');
-- 20
ALTER TABLE loans ADD COLUMN days_out INT GENERATED ALWAYS AS (returned_on - loaned_on) STORED;
-- 21
ALTER TABLE members RENAME COLUMN full_name TO name;
ALTER TABLE members RENAME COLUMN name TO full_name;
ALTER TABLE members ADD COLUMN is_blocked BOOLEAN NOT NULL DEFAULT false;
