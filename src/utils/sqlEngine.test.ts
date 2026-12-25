import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAcademyDatabase, executeSql } from './sqlEngine.ts';

describe('Offline SQL Engine', () => {
  it('supports SHOW TABLES', () => {
    const db = createAcademyDatabase();
    const res = executeSql('SHOW TABLES;', db);
    assert.equal(res.ok, true);
    assert.equal(res.rowCount, 5);
    assert.deepEqual(res.columns, ['table_name', 'rows']);
  });

  it('filters with WHERE, ORDER BY DESC, and LIMIT', () => {
    const db = createAcademyDatabase();
    const res = executeSql(
      'SELECT name, xp FROM students WHERE xp > 3500 ORDER BY xp DESC LIMIT 2;',
      db,
    );
    assert.equal(res.ok, true);
    assert.equal(res.rowCount, 2);
    assert.equal(res.rows[0].name, 'Omar');
    assert.equal(res.rows[1].name, 'Arjun');
  });

  it('supports INNER JOIN with aliases', () => {
    const db = createAcademyDatabase();
    const res = executeSql(
      'SELECT s.name, d.dept_name FROM students s INNER JOIN departments d ON s.dept_id = d.id;',
      db,
    );
    assert.equal(res.ok, true);
    assert.equal(res.rowCount, 8);
    assert.deepEqual(res.columns, ['name', 'dept_name']);
    const maya = res.rows.find((r) => r.name === 'Maya');
    assert.equal(maya?.dept_name, 'AI Engineering');
  });

  it('supports LEFT JOIN preserving unmatched rows', () => {
    const db = createAcademyDatabase();
    const res = executeSql(
      'SELECT s.name, e.score FROM students s LEFT JOIN enrollments e ON s.id = e.student_id WHERE s.id = 7;',
      db,
    );
    assert.equal(res.ok, true);
    assert.equal(res.rowCount, 1);
    assert.equal(res.rows[0].name, 'Zoe');
    assert.equal(res.rows[0].score, null);
  });

  it('supports GROUP BY, aggregates, and HAVING', () => {
    const db = createAcademyDatabase();
    const res = executeSql(
      'SELECT track, COUNT(*) AS total, AVG(xp) AS avg_xp FROM students GROUP BY track HAVING COUNT(*) >= 2 ORDER BY avg_xp DESC;',
      db,
    );
    assert.equal(res.ok, true);
    assert.equal(res.rowCount, 3);
    assert.equal(res.rows[0].track, 'AI');
    assert.equal(res.rows[0].total, 2);
  });

  it('supports LIKE, IN, and DISTINCT', () => {
    const db = createAcademyDatabase();
    const resLike = executeSql("SELECT name FROM students WHERE city LIKE 'B%';", db);
    assert.equal(resLike.ok, true);
    assert.equal(resLike.rowCount, 1);
    assert.equal(resLike.rows[0].name, 'Maya');

    const resIn = executeSql("SELECT DISTINCT track FROM students WHERE track IN ('AI', 'Web');", db);
    assert.equal(resIn.ok, true);
    assert.equal(resIn.rowCount, 2);
  });

  it('supports INSERT, UPDATE, and DELETE mutations', () => {
    const db = createAcademyDatabase();
    const ins = executeSql(
      "INSERT INTO students (id, name, track, xp, city, dept_id) VALUES (99, 'Nova', 'AI', 4800, 'Seoul', 1);",
      db,
    );
    assert.equal(ins.ok, true);
    assert.equal(db.students.rows.length, 9);

    const upd = executeSql("UPDATE students SET xp = 5000 WHERE id = 99;", db);
    assert.equal(upd.ok, true);
    assert.equal(upd.affectedRows, 1);

    const del = executeSql('DELETE FROM students WHERE id = 99;', db);
    assert.equal(del.ok, true);
    assert.equal(del.affectedRows, 1);
    assert.equal(db.students.rows.length, 8);
  });

  it('returns clear errors for empty, invalid syntax, and unknown tables', () => {
    const db = createAcademyDatabase();
    assert.equal(executeSql('', db).ok, false);
    assert.equal(executeSql('DROP TABLE students;', db).ok, false);
    assert.equal(executeSql('SELECT * FROM nonexistent;', db).ok, false);
  });
});
