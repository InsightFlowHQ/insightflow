-- Solutions: 03 JOINs  (database: sql_joins)
\c sql_joins

-- 1
SELECT c.code, c.title, t.full_name
FROM courses c JOIN teachers t ON t.teacher_id = c.teacher_id;
-- 2
SELECT s.first_name || ' ' || s.last_name AS student, c.title, e.semester, e.grade
FROM enrollments e
JOIN students s ON s.student_id = e.student_id
JOIN courses  c ON c.course_id  = e.course_id
ORDER BY student;
-- 3
SELECT s.first_name, s.last_name
FROM students s
JOIN enrollments e ON e.student_id = s.student_id
JOIN courses c ON c.course_id = e.course_id
WHERE c.code = 'CS201';
-- 4
SELECT t.full_name, COUNT(e.student_id) AS students
FROM teachers t
JOIN courses c ON c.teacher_id = t.teacher_id
JOIN enrollments e ON e.course_id = c.course_id
GROUP BY t.teacher_id, t.full_name ORDER BY students DESC;

-- 5
SELECT c.code, c.title, COALESCE(t.full_name, 'TBA') AS teacher
FROM courses c LEFT JOIN teachers t ON t.teacher_id = c.teacher_id;
-- 6
SELECT t.full_name, c.title
FROM teachers t LEFT JOIN courses c ON c.teacher_id = t.teacher_id
ORDER BY t.full_name;
-- 7
SELECT s.* FROM students s
LEFT JOIN enrollments e ON e.student_id = s.student_id
WHERE e.enrollment_id IS NULL;
-- 8
SELECT c.* FROM courses c
LEFT JOIN enrollments e ON e.course_id = c.course_id
WHERE e.enrollment_id IS NULL;
-- 9
SELECT t.full_name, c.code, c.title
FROM teachers t FULL OUTER JOIN courses c ON c.teacher_id = t.teacher_id
ORDER BY t.full_name NULLS FIRST;
-- 10  (NOT IN returns nothing at all if the subquery contains a NULL — prefer NOT EXISTS)
SELECT * FROM students s
WHERE NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.student_id = s.student_id);
SELECT * FROM students
WHERE student_id NOT IN (SELECT student_id FROM enrollments);

-- 11
SELECT c.department,
       COUNT(DISTINCT c.course_id)  AS courses,
       COUNT(DISTINCT e.student_id) AS students,
       ROUND(AVG(e.score), 1)       AS avg_score
FROM courses c LEFT JOIN enrollments e ON e.course_id = c.course_id
GROUP BY c.department;
-- 12
SELECT s.first_name, s.last_name, COALESCE(SUM(c.credits), 0) AS credits
FROM students s
LEFT JOIN enrollments e ON e.student_id = s.student_id AND e.grade IN ('A','B','C','D')
LEFT JOIN courses c ON c.course_id = e.course_id
GROUP BY s.student_id, s.first_name, s.last_name
ORDER BY credits DESC;
-- 13
SELECT s.first_name, s.last_name, ROUND(AVG(e.score), 1) AS avg_score, COUNT(*) AS courses
FROM students s JOIN enrollments e ON e.student_id = s.student_id
WHERE e.score IS NOT NULL
GROUP BY s.student_id, s.first_name, s.last_name
ORDER BY avg_score DESC LIMIT 5;
-- 14
SELECT t.full_name, ROUND(AVG(e.score), 1) AS avg_score
FROM teachers t
JOIN courses c ON c.teacher_id = t.teacher_id
JOIN enrollments e ON e.course_id = c.course_id
GROUP BY t.teacher_id, t.full_name
HAVING AVG(e.score) > 70;

-- 15
SELECT s.first_name || ' ' || s.last_name AS student,
       m.first_name || ' ' || m.last_name AS mentor
FROM students s LEFT JOIN students m ON m.student_id = s.mentor_id;
-- 16
SELECT m.first_name, m.last_name, COUNT(*) AS mentees
FROM students s JOIN students m ON m.student_id = s.mentor_id
GROUP BY m.student_id, m.first_name, m.last_name;
-- 17
SELECT a.first_name AS student_a, b.first_name AS student_b, a.city
FROM students a JOIN students b ON a.city = b.city AND a.student_id < b.student_id
ORDER BY a.city;

-- 18
SELECT c.code, sem.semester
FROM courses c CROSS JOIN semesters sem
WHERE c.department = 'Computer Science';
-- 19
SELECT c.code, sem.semester
FROM courses c CROSS JOIN semesters sem
WHERE c.department = 'Computer Science'
  AND EXISTS (SELECT 1 FROM enrollments e
              WHERE e.course_id = c.course_id AND e.semester = sem.semester);
-- 20
SELECT s.first_name, s.last_name
FROM students s
WHERE EXISTS (SELECT 1 FROM enrollments e JOIN courses c USING (course_id)
              WHERE e.student_id = s.student_id AND c.department = 'Computer Science')
  AND EXISTS (SELECT 1 FROM enrollments e JOIN courses c USING (course_id)
              WHERE e.student_id = s.student_id AND c.department = 'Mathematics');
-- 21
WITH avg_scores AS (
    SELECT student_id, AVG(score) AS avg_score
    FROM enrollments WHERE score IS NOT NULL GROUP BY student_id
)
SELECT s.first_name AS student, ROUND(sa.avg_score, 1) AS student_avg,
       m.first_name AS mentor,  ROUND(ma.avg_score, 1) AS mentor_avg
FROM students s
JOIN students m    ON m.student_id = s.mentor_id
JOIN avg_scores sa ON sa.student_id = s.student_id
JOIN avg_scores ma ON ma.student_id = m.student_id
WHERE ma.avg_score > sa.avg_score;
