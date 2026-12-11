# 03 · JOINs

**Database:** `sql_joins` (a college)  
**Tables:** `teachers` (30), `courses` (30), `students` (40), `enrollments` (~100), `semesters` (3)  
**Topics:** INNER / LEFT / RIGHT / FULL OUTER / CROSS / SELF joins, joining 3+ tables, anti-joins, semi-joins, USING vs ON

Built-in "gotchas" to discover:
- some courses have **no teacher** (teacher_id NULL) and some teachers teach **nothing**
- some students **never enrolled**, some courses have **no students**
- `students.mentor_id` points to another student (self-join)
- some scores are NULL (course still in progress)

## INNER JOIN
1. List each course's code, title and the teacher's name (only courses that have a teacher).
2. List every enrollment as: student full name, course title, semester, grade.
3. Students who took **Databases** (CS201).
4. For each teacher, the number of students across all their courses.

## OUTER JOINs
5. All courses with their teacher's name — courses without a teacher should still appear (show `'TBA'`).
6. All teachers and the courses they teach — teachers with no course should still appear.
7. Students who have **never enrolled** in anything (LEFT JOIN … WHERE … IS NULL).
8. Courses that **nobody** enrolled in.
9. Using FULL OUTER JOIN between `teachers` and `courses`, show every teacher and every course, matched where possible.
10. Rewrite #7 using `NOT EXISTS`. Then again using `NOT IN`. Which one would break if `student_id` could be NULL?

## Multiple tables
11. For each department: number of courses, number of distinct students enrolled, and average score.
12. Each student's total credits earned (only count completed courses with grade A–D).
13. The top 5 students by average score (completed courses only), with how many courses they took.
14. Teachers whose students' average score is above 70.

## SELF JOIN
15. List each student with their mentor's name (students without a mentor: show NULL).
16. Mentors and how many mentees each has.
17. Pairs of students from the **same city** (show each pair only once — hint: `a.student_id < b.student_id`).

## CROSS JOIN & others
18. Create every possible (course, semester) combination for Computer Science courses.
19. Which (course, semester) combinations from #18 actually had at least one enrollment? (semi-join with `EXISTS`)
20. Students enrolled in **both** a Computer Science and a Mathematics course.
21. Students whose mentor got a better average score than they did.

Answers: [`solutions.sql`](solutions.sql)
