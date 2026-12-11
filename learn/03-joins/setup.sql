-- Module 03: JOINs (INNER, LEFT, RIGHT, FULL, CROSS, SELF, anti/semi joins)
-- Database: sql_joins  (a small college)
\set ON_ERROR_STOP on
SET client_min_messages = warning;
DROP DATABASE IF EXISTS sql_joins WITH (FORCE);
CREATE DATABASE sql_joins;
\c sql_joins
SET client_min_messages = warning;

CREATE TABLE teachers (
    teacher_id  SERIAL PRIMARY KEY,
    full_name   TEXT NOT NULL,
    department  TEXT NOT NULL,
    hired_year  INT NOT NULL
);

INSERT INTO teachers (full_name, department, hired_year)
SELECT name,
       (ARRAY['Computer Science','Mathematics','Physics','Economics','English','Biology'])[1 + n % 6],
       2005 + (n * 7) % 19
FROM unnest(ARRAY[
 'Dr. Asha Menon','Dr. Rajiv Bhatt','Prof. Leela Nair','Dr. Suresh Pillai','Prof. Kamal Hassan',
 'Dr. Nirmala Sinha','Prof. Ved Prakash','Dr. Usha Rani','Prof. Arvind Joshi','Dr. Meenakshi Iyer',
 'Prof. Gopal Krishna','Dr. Fiona D''Souza','Prof. Harish Chandra','Dr. Rekha Shah','Prof. Mohan Lal',
 'Dr. Sunita Williams','Prof. Anil Kapoor','Dr. Shalini Verma','Prof. Ramesh Babu','Dr. Kavita Rao',
 'Prof. Joseph Mathew','Dr. Pooja Hegde','Prof. Sameer Kulkarni','Dr. Anjali Das','Prof. Tarun Bose',
 'Dr. Geeta Phogat','Prof. Vinod Mehra','Dr. Lata Mangesh','Prof. Irfan Pathan','Dr. Zeenat Aman'
]) WITH ORDINALITY AS t(name, n);

CREATE TABLE courses (
    course_id   SERIAL PRIMARY KEY,
    code        TEXT UNIQUE NOT NULL,
    title       TEXT NOT NULL,
    department  TEXT NOT NULL,
    credits     INT NOT NULL,
    teacher_id  INT REFERENCES teachers(teacher_id)   -- NULL = not yet assigned
);

INSERT INTO courses (code, title, department, credits, teacher_id)
SELECT code, title, dept, credits, CASE WHEN n <= 27 THEN n END
FROM unnest(
 ARRAY['CS101','CS102','CS201','CS202','CS301','CS302','MA101','MA102','MA201','MA301',
       'PH101','PH102','PH201','EC101','EC102','EC201','EC301','EN101','EN102','EN201',
       'BI101','BI102','BI201','CS401','MA401','PH301','EC401','EN301','BI301','CS499'],
 ARRAY['Intro to Programming','Data Structures','Databases','Operating Systems','Machine Learning','Computer Networks',
       'Calculus I','Linear Algebra','Probability','Real Analysis',
       'Mechanics','Electromagnetism','Quantum Physics','Microeconomics','Macroeconomics','Econometrics','Game Theory',
       'Academic Writing','World Literature','Creative Writing',
       'Cell Biology','Genetics','Ecology','Distributed Systems','Number Theory','Astrophysics','Behavioral Economics',
       'Shakespeare','Bioinformatics','Capstone Project'],
 ARRAY['Computer Science','Computer Science','Computer Science','Computer Science','Computer Science','Computer Science',
       'Mathematics','Mathematics','Mathematics','Mathematics',
       'Physics','Physics','Physics','Economics','Economics','Economics','Economics',
       'English','English','English',
       'Biology','Biology','Biology','Computer Science','Mathematics','Physics','Economics',
       'English','Biology','Computer Science'],
 ARRAY[4,4,4,3,4,3,4,3,3,4,4,4,4,3,3,4,3,2,3,2,4,4,3,4,3,3,3,3,4,6]
) WITH ORDINALITY AS t(code, title, dept, credits, n);

CREATE TABLE students (
    student_id     SERIAL PRIMARY KEY,
    first_name     TEXT NOT NULL,
    last_name      TEXT NOT NULL,
    birth_date     DATE NOT NULL,
    city           TEXT NOT NULL,
    enrolled_year  INT NOT NULL,
    mentor_id      INT REFERENCES students(student_id)   -- a senior student mentor (self-reference)
);

INSERT INTO students (first_name, last_name, birth_date, city, enrolled_year)
SELECT f, l,
       DATE '2001-01-01' + (n * 41)::int,
       (ARRAY['Mumbai','Delhi','Bengaluru','Chennai','Kolkata','Pune','Jaipur'])[1 + n % 7],
       2021 + n % 4
FROM unnest(
 ARRAY['Aanya','Vihaan','Saanvi','Reyansh','Myra','Ayaan','Kiara','Atharv','Anika','Krish',
       'Pari','Shaurya','Navya','Dhruv','Ira','Kabir','Diya','Arnav','Sara','Rudra',
       'Aadhya','Advik','Anvi','Ishaan','Riya','Vivaan','Tara','Yuvan','Zara','Aryan',
       'Meher','Neil','Avni','Om','Siya','Parth','Jiya','Rehan','Mahi','Veer'],
 ARRAY['Shah','Mehta','Reddy','Kumar','Singh','Khan','Iyer','Patil','Ghosh','Nair',
       'Joshi','Verma','Das','Rao','Kapoor','Bose','Jain','Gupta','Ali','Mishra',
       'Pillai','Saxena','Sharma','Chopra','Menon','Bhat','Desai','Sinha','Shaikh','Malhotra',
       'Kaur','Sen','Yadav','Pandey','Agarwal','Thakur','Arora','Qureshi','Rana','Dutta']
) WITH ORDINALITY AS t(f, l, n);

-- students 21..40 get a mentor from students 1..20 (except every 3rd)
UPDATE students SET mentor_id = student_id - 20
WHERE student_id > 20 AND student_id % 3 <> 0;

CREATE TABLE enrollments (
    enrollment_id  SERIAL PRIMARY KEY,
    student_id     INT NOT NULL REFERENCES students(student_id),
    course_id      INT NOT NULL REFERENCES courses(course_id),
    semester       TEXT NOT NULL,
    score          INT,           -- NULL = still in progress
    grade          TEXT,
    UNIQUE (student_id, course_id)
);

-- students 35..40 never enroll; courses 29 and 30 never get students
INSERT INTO enrollments (student_id, course_id, semester, score)
SELECT s, 1 + ((s * 3 + k * 7) % 28),
       (ARRAY['2024-Fall','2025-Spring'])[1 + k % 2],
       CASE WHEN k % 2 = 1 AND s % 5 = 0 THEN NULL ELSE 40 + (s * 7 + k * 13) % 60 END
FROM generate_series(1, 34) s
CROSS JOIN generate_series(0, 3) k
WHERE k < 2 + s % 3;

UPDATE enrollments SET grade = CASE
    WHEN score IS NULL THEN NULL
    WHEN score >= 85 THEN 'A' WHEN score >= 70 THEN 'B'
    WHEN score >= 55 THEN 'C' WHEN score >= 45 THEN 'D' ELSE 'F' END;

CREATE TABLE semesters (semester TEXT PRIMARY KEY, starts_on DATE NOT NULL);
INSERT INTO semesters VALUES ('2024-Fall','2024-08-01'),('2025-Spring','2025-01-06'),('2025-Fall','2025-08-01');
