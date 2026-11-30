// FoCT SQL Lab: example scripts (Samples & examples menu). During an exam the lab server sends this file empty (server/exam_mode.py, EXAMPLE_STUBS).
// needs: the sample database an example loads first; engine: the engine it switches to.
export const EXAMPLES = {
  "SELECT, WHERE, ORDER BY": { needs: "company", sql: `-- Load the Company sample first (menu > Sample databases).
SELECT ename, job, sal
FROM emp
WHERE sal > 40000 AND deptno IN (10, 20)
ORDER BY sal DESC;

SELECT DISTINCT job FROM emp ORDER BY job;

SELECT ename, sal, sal * 12 AS annual_salary FROM emp WHERE comm IS NULL;
` },
  "Joins": { needs: "company", sql: `-- Inner join: employees with their department
SELECT e.ename, e.job, d.dname, d.loc
FROM emp e JOIN dept d ON e.deptno = d.deptno
ORDER BY d.dname, e.ename;

-- Self join: employee and manager
SELECT e.ename AS employee, m.ename AS manager
FROM emp e LEFT JOIN emp m ON e.mgr = m.empno;

-- Non-equi join: salary grade
SELECT e.ename, e.sal, s.grade
FROM emp e JOIN salgrade s ON e.sal BETWEEN s.losal AND s.hisal;

-- Outer join: departments without employees
SELECT d.dname, COUNT(e.empno) AS staff
FROM dept d LEFT JOIN emp e ON e.deptno = d.deptno
GROUP BY d.dname;
` },
  "GROUP BY and HAVING": { needs: "company", sql: `SELECT deptno, COUNT(*) AS employees, SUM(sal) AS total, ROUND(AVG(sal), 2) AS average,
       MIN(sal) AS lowest, MAX(sal) AS highest
FROM emp
GROUP BY deptno
ORDER BY deptno;

SELECT job, COUNT(*) AS n
FROM emp
GROUP BY job
HAVING COUNT(*) > 1;
` },
  "Subqueries": { needs: "company", sql: `-- Earns more than the average
SELECT ename, sal FROM emp WHERE sal > (SELECT AVG(sal) FROM emp);

-- Highest paid employee in each department (correlated subquery)
SELECT e.deptno, e.ename, e.sal
FROM emp e
WHERE e.sal = (SELECT MAX(sal) FROM emp WHERE deptno = e.deptno)
ORDER BY e.deptno;

-- Second highest salary
SELECT MAX(sal) AS second_highest FROM emp WHERE sal < (SELECT MAX(sal) FROM emp);
` },
  "Views": { needs: "university", sql: `DROP VIEW IF EXISTS toppers;

CREATE VIEW toppers AS
SELECT s.roll_no, s.name, d.dept_name, s.cgpa
FROM student s JOIN department d ON s.dept_id = d.dept_id
WHERE s.cgpa >= 8.5;

SELECT * FROM toppers ORDER BY cgpa DESC;
` },
  "Aggregates on marks": { needs: "university", sql: `SELECT c.title, COUNT(*) AS students, ROUND(AVG(e.marks), 1) AS avg_marks, MAX(e.marks) AS best
FROM enrollment e JOIN course c ON c.course_id = e.course_id
GROUP BY c.title
ORDER BY avg_marks DESC;

SELECT s.name, SUM(c.credits) AS credits_taken
FROM student s JOIN enrollment e ON e.roll_no = s.roll_no JOIN course c ON c.course_id = e.course_id
GROUP BY s.name
ORDER BY credits_taken DESC;
` },
  "Transactions": { needs: "company", sql: `BEGIN;
UPDATE emp SET sal = sal * 1.10 WHERE deptno = 20;
SELECT ename, sal FROM emp WHERE deptno = 20;
ROLLBACK;  -- undo the raise

SELECT ename, sal FROM emp WHERE deptno = 20;
` },
  "Trigger (SQLite)": { needs: "library", engine: "sqlite", sql: `-- Keep the number of available copies up to date (SQLite trigger syntax)
DROP TRIGGER IF EXISTS on_issue;
CREATE TRIGGER on_issue AFTER INSERT ON issue
BEGIN
  UPDATE book SET copies = copies - 1 WHERE book_id = NEW.book_id;
END;

INSERT INTO issue VALUES (7, 7, 2, '2026-11-18', NULL);
SELECT book_id, title, copies FROM book WHERE book_id = 7;
` },
  "Trigger and function (PostgreSQL)": { needs: "library", engine: "postgres", sql: `-- PL/pgSQL: trigger function + trigger
CREATE OR REPLACE FUNCTION book_issued() RETURNS trigger AS $$
BEGIN
  IF (SELECT copies FROM book WHERE book_id = NEW.book_id) <= 0 THEN
    RAISE EXCEPTION 'No copies of book % left', NEW.book_id;
  END IF;
  UPDATE book SET copies = copies - 1 WHERE book_id = NEW.book_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS on_issue ON issue;
CREATE TRIGGER on_issue BEFORE INSERT ON issue
FOR EACH ROW EXECUTE FUNCTION book_issued();

INSERT INTO issue VALUES (7, 7, 2, '2026-11-18', NULL);
SELECT book_id, title, copies FROM book WHERE book_id = 7;
` },
  "Stored procedure (PostgreSQL)": { needs: "company", engine: "postgres", sql: `CREATE OR REPLACE PROCEDURE give_raise(p_dept INTEGER, p_percent NUMERIC)
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE emp SET sal = ROUND(sal * (1 + p_percent / 100), 2) WHERE deptno = p_dept;
  RAISE NOTICE 'Raised salaries in department % by % percent', p_dept, p_percent;
END;
$$;

CALL give_raise(10, 5);
SELECT ename, sal FROM emp WHERE deptno = 10;

CREATE OR REPLACE FUNCTION annual_pay(p_empno INTEGER) RETURNS NUMERIC AS $$
  SELECT sal * 12 + COALESCE(comm, 0) FROM emp WHERE empno = p_empno;
$$ LANGUAGE sql;

SELECT ename, annual_pay(empno) FROM emp ORDER BY 2 DESC;
` },
};
