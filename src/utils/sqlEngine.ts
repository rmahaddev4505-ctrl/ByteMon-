import type { SqlExecutionResult, SqlTable } from '../types';

export function createAcademyDatabase(): Record<string, SqlTable> {
  return {
    students: {
      name: 'students',
      columns: ['id', 'name', 'track', 'xp', 'city', 'dept_id'],
      rows: [
        { id: 1, name: 'Maya', track: 'AI', xp: 4200, city: 'Bengaluru', dept_id: 1 },
        { id: 2, name: 'Liam', track: 'SQL', xp: 2850, city: 'Austin', dept_id: 2 },
        { id: 3, name: 'Amina', track: 'Python', xp: 3900, city: 'London', dept_id: 1 },
        { id: 4, name: 'Kenji', track: 'Web', xp: 3100, city: 'Tokyo', dept_id: 3 },
        { id: 5, name: 'Sofia', track: 'Java', xp: 3450, city: 'Madrid', dept_id: 4 },
        { id: 6, name: 'Omar', track: 'AI', xp: 5100, city: 'Cairo', dept_id: 1 },
        { id: 7, name: 'Zoe', track: 'SQL', xp: 1950, city: 'Toronto', dept_id: 2 },
        { id: 8, name: 'Arjun', track: 'Python', xp: 4650, city: 'Pune', dept_id: 1 },
      ],
    },
    departments: {
      name: 'departments',
      columns: ['id', 'dept_name', 'lead', 'budget'],
      rows: [
        { id: 1, dept_name: 'AI Engineering', lead: 'Dr. Rao', budget: 180000 },
        { id: 2, dept_name: 'Data Systems', lead: 'Prof. Chen', budget: 140000 },
        { id: 3, dept_name: 'Web Platform', lead: 'Sara Lin', budget: 115000 },
        { id: 4, dept_name: 'Core Backend', lead: 'David Park', budget: 155000 },
      ],
    },
    courses: {
      name: 'courses',
      columns: ['id', 'title', 'category', 'credits', 'level'],
      rows: [
        { id: 101, title: 'SQL Foundations', category: 'SQL', credits: 3, level: 'Beginner' },
        { id: 102, title: 'Query Optimization', category: 'SQL', credits: 4, level: 'Advanced' },
        { id: 103, title: 'Python Automation', category: 'Python', credits: 3, level: 'Beginner' },
        { id: 104, title: 'Async Python & APIs', category: 'Python', credits: 4, level: 'Advanced' },
        { id: 105, title: 'DOM & Modern CSS', category: 'Web', credits: 3, level: 'Beginner' },
        { id: 106, title: 'Java OOP & JVM', category: 'Java', credits: 4, level: 'Intermediate' },
        { id: 107, title: 'RAG & Vector Search', category: 'AI', credits: 5, level: 'Advanced' },
      ],
    },
    enrollments: {
      name: 'enrollments',
      columns: ['id', 'student_id', 'course_id', 'score'],
      rows: [
        { id: 1, student_id: 1, course_id: 107, score: 96 },
        { id: 2, student_id: 1, course_id: 102, score: 91 },
        { id: 3, student_id: 2, course_id: 101, score: 88 },
        { id: 4, student_id: 2, course_id: 102, score: 84 },
        { id: 5, student_id: 3, course_id: 104, score: 94 },
        { id: 6, student_id: 4, course_id: 105, score: 90 },
        { id: 7, student_id: 5, course_id: 106, score: 89 },
        { id: 8, student_id: 6, course_id: 107, score: 98 },
        { id: 9, student_id: 8, course_id: 104, score: 92 },
      ],
    },
    queries_log: {
      name: 'queries_log',
      columns: ['id', 'user_id', 'latency_ms', 'tokens', 'status'],
      rows: [
        { id: 1, user_id: 1, latency_ms: 145, tokens: 620, status: 'OK' },
        { id: 2, user_id: 2, latency_ms: 1850, tokens: 4100, status: 'SLOW' },
        { id: 3, user_id: 3, latency_ms: 210, tokens: 890, status: 'OK' },
        { id: 4, user_id: 6, latency_ms: 340, tokens: 1200, status: 'OK' },
        { id: 5, user_id: 8, latency_ms: 2420, tokens: 5300, status: 'TIMEOUT' },
      ],
    },
  };
}

type Row = Record<string, string | number | null>;

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inQuote = false;
  let quoteChar = '';
  let current = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuote) {
      current += ch;
      if (ch === quoteChar) inQuote = false;
      continue;
    }
    if (ch === "'" || ch === '"') {
      inQuote = true;
      quoteChar = ch;
      current += ch;
    } else if (ch === '(') {
      depth++;
      current += ch;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (ch === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function unquote(raw: string): string | number | null {
  const s = raw.trim();
  if (/^null$/i.test(s)) return null;
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) {
    return s.slice(1, -1);
  }
  const num = Number(s);
  if (s !== '' && !Number.isNaN(num)) return num;
  return s;
}

function lookupField(row: Row, rawCol: string): string | number | null {
  const col = rawCol.trim().toLowerCase();
  if (col in row) return row[col];
  const bare = col.includes('.') ? col.split('.').pop()! : col;
  if (bare in row) return row[bare];
  for (const k of Object.keys(row)) {
    if (k.toLowerCase() === col || k.toLowerCase().endsWith('.' + bare)) {
      return row[k];
    }
  }
  return null;
}

function evaluateSingleCondition(row: Row, cond: string): boolean {
  const trimmed = cond.trim().replace(/^\((.*)\)$/, '$1').trim();
  if (!trimmed) return true;

  // IS NULL / IS NOT NULL
  const isNullMatch = trimmed.match(/^([a-zA-Z0-9_.]+)\s+IS\s+(NOT\s+)?NULL$/i);
  if (isNullMatch) {
    const val = lookupField(row, isNullMatch[1]);
    return isNullMatch[2] ? val !== null && val !== undefined : val === null || val === undefined;
  }

  // LIKE
  const likeMatch = trimmed.match(/^([a-zA-Z0-9_.]+)\s+LIKE\s+['"]([^'"]*)['"]$/i);
  if (likeMatch) {
    const val = String(lookupField(row, likeMatch[1]) ?? '');
    const regexStr = '^' + likeMatch[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$';
    return new RegExp(regexStr, 'i').test(val);
  }

  // IN (...)
  const inMatch = trimmed.match(/^([a-zA-Z0-9_.]+)\s+IN\s*\(([^)]+)\)$/i);
  if (inMatch) {
    const val = lookupField(row, inMatch[1]);
    const list = splitTopLevelCommas(inMatch[2]).map(unquote);
    return list.some((item) => String(item).toLowerCase() === String(val).toLowerCase());
  }

  // Binary comparison
  const cmpMatch = trimmed.match(/^([a-zA-Z0-9_.]+)\s*(=|!=|<>|<=|>=|<|>)\s*(.+)$/);
  if (!cmpMatch) return true;
  const [, leftCol, op, rightRaw] = cmpMatch;
  const left = lookupField(row, leftCol);
  const right = unquote(rightRaw);

  if (typeof left === 'number' && typeof right === 'number') {
    if (op === '=') return left === right;
    if (op === '!=' || op === '<>') return left !== right;
    if (op === '<') return left < right;
    if (op === '>') return left > right;
    if (op === '<=') return left <= right;
    if (op === '>=') return left >= right;
  }
  const ls = String(left ?? '').toLowerCase();
  const rs = String(right ?? '').toLowerCase();
  if (op === '=') return ls === rs;
  if (op === '!=' || op === '<>') return ls !== rs;
  if (op === '<') return ls < rs;
  if (op === '>') return ls > rs;
  if (op === '<=') return ls <= rs;
  if (op === '>=') return ls >= rs;
  return false;
}

function evaluateWhere(row: Row, whereClause: string): boolean {
  if (!whereClause.trim()) return true;
  const orParts = whereClause.split(/\s+OR\s+/i);
  return orParts.some((orPart) => {
    const andParts = orPart.split(/\s+AND\s+/i);
    return andParts.every((andPart) => evaluateSingleCondition(row, andPart));
  });
}

function computeAggregate(rows: Row[], expr: string): number | string | null {
  const m = expr.trim().match(/^(COUNT|SUM|AVG|MIN|MAX)\s*\(\s*([^)]+)\s*\)$/i);
  if (!m) return null;
  const fn = m[1].toUpperCase();
  const arg = m[2].trim();
  if (fn === 'COUNT') {
    if (arg === '*') return rows.length;
    return rows.filter((r) => lookupField(r, arg) !== null && lookupField(r, arg) !== undefined).length;
  }
  const vals = rows
    .map((r) => lookupField(r, arg))
    .filter((v): v is number => typeof v === 'number');
  if (vals.length === 0) return 0;
  if (fn === 'SUM') return Number(vals.reduce((a, b) => a + b, 0).toFixed(2));
  if (fn === 'AVG') return Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2));
  if (fn === 'MIN') return Math.min(...vals);
  if (fn === 'MAX') return Math.max(...vals);
  return 0;
}

function hasAggregate(selectItems: string[]): boolean {
  return selectItems.some((item) => /\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(item));
}

function parseTableRef(ref: string): { table: string; alias: string } {
  const m = ref.trim().match(/^([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*))?$/i);
  if (!m) return { table: ref.trim().toLowerCase(), alias: ref.trim().toLowerCase() };
  return { table: m[1].toLowerCase(), alias: (m[2] ?? m[1]).toLowerCase() };
}

function qualifyRow(tableAlias: string, row: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    out[`${tableAlias}.${k.toLowerCase()}`] = v;
    if (!(k.toLowerCase() in out)) out[k.toLowerCase()] = v;
  }
  return out;
}

export function executeSql(rawQuery: string, db: Record<string, SqlTable>): SqlExecutionResult {
  const cleaned = rawQuery.replace(/--.*$/gm, '').trim().replace(/;+\s*$/, '').trim();
  if (!cleaned) {
    return { ok: false, columns: [], rows: [], rowCount: 0, message: 'Enter a SQL query to execute.', error: 'Empty query' };
  }

  // SHOW TABLES
  if (/^SHOW\s+TABLES$/i.test(cleaned)) {
    const rows = Object.keys(db).map((t) => ({ table_name: t, rows: db[t].rows.length }));
    return { ok: true, columns: ['table_name', 'rows'], rows, rowCount: rows.length, message: `${rows.length} tables available.` };
  }

  // INSERT INTO
  const insertMatch = cleaned.match(/^INSERT\s+INTO\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)$/i);
  if (insertMatch) {
    const tableName = insertMatch[1].toLowerCase();
    const table = db[tableName];
    if (!table) {
      return { ok: false, columns: [], rows: [], rowCount: 0, message: `Unknown table: ${tableName}`, error: `Table '${tableName}' not found` };
    }
    const cols = splitTopLevelCommas(insertMatch[2]).map((c) => c.toLowerCase());
    const vals = splitTopLevelCommas(insertMatch[3]).map(unquote);
    if (cols.length !== vals.length) {
      return { ok: false, columns: [], rows: [], rowCount: 0, message: 'Column count does not match value count.', error: 'Column/value mismatch' };
    }
    const newRow: Row = {};
    for (const c of table.columns) newRow[c] = null;
    cols.forEach((c, idx) => { newRow[c] = vals[idx]; });
    table.rows.push(newRow);
    return { ok: true, columns: table.columns, rows: [newRow], rowCount: 1, affectedRows: 1, message: `Inserted 1 row into ${tableName}.` };
  }

  // DELETE FROM
  const deleteMatch = cleaned.match(/^DELETE\s+FROM\s+([a-zA-Z_][a-zA-Z0-9_]*)(?:\s+WHERE\s+([\s\S]+))?$/i);
  if (deleteMatch) {
    const tableName = deleteMatch[1].toLowerCase();
    const table = db[tableName];
    if (!table) {
      return { ok: false, columns: [], rows: [], rowCount: 0, message: `Unknown table: ${tableName}`, error: `Table '${tableName}' not found` };
    }
    const before = table.rows.length;
    const whereClause = deleteMatch[2] ?? '';
    table.rows = whereClause ? table.rows.filter((r) => !evaluateWhere(r, whereClause)) : [];
    const affected = before - table.rows.length;
    return { ok: true, columns: ['affected_rows'], rows: [{ affected_rows: affected }], rowCount: 1, affectedRows: affected, message: `Deleted ${affected} row(s) from ${tableName}.` };
  }

  // UPDATE
  const updateMatch = cleaned.match(/^UPDATE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+SET\s+([\s\S]+?)(?:\s+WHERE\s+([\s\S]+))?$/i);
  if (updateMatch) {
    const tableName = updateMatch[1].toLowerCase();
    const table = db[tableName];
    if (!table) {
      return { ok: false, columns: [], rows: [], rowCount: 0, message: `Unknown table: ${tableName}`, error: `Table '${tableName}' not found` };
    }
    const assignments = splitTopLevelCommas(updateMatch[2]).map((a) => {
      const idx = a.indexOf('=');
      return { col: a.slice(0, idx).trim().toLowerCase(), val: unquote(a.slice(idx + 1)) };
    });
    const whereClause = updateMatch[3] ?? '';
    let affected = 0;
    for (const r of table.rows) {
      if (!whereClause || evaluateWhere(r, whereClause)) {
        for (const a of assignments) r[a.col] = a.val;
        affected++;
      }
    }
    return { ok: true, columns: ['affected_rows'], rows: [{ affected_rows: affected }], rowCount: 1, affectedRows: affected, message: `Updated ${affected} row(s) in ${tableName}.` };
  }

  // SELECT
  const aliasPattern = '(?:\\s+(?:AS\\s+)?(?!(?:WHERE|INNER|LEFT|RIGHT|JOIN|ON|GROUP|HAVING|ORDER|LIMIT)\\b)[a-zA-Z_][a-zA-Z0-9_]*)?';
  const selectRegex = new RegExp(
    `^SELECT\\s+(DISTINCT\\s+)?([\\s\\S]+?)\\s+FROM\\s+([a-zA-Z_][a-zA-Z0-9_]*${aliasPattern})([\\s\\S]*)$`,
    'i',
  );
  const selectMatch = cleaned.match(selectRegex);
  if (!selectMatch) {
    return {
      ok: false,
      columns: [],
      rows: [],
      rowCount: 0,
      message: 'Syntax error. Supported: SELECT, INSERT, UPDATE, DELETE, SHOW TABLES.',
      error: 'Unsupported or malformed SQL syntax',
    };
  }

  const isDistinct = Boolean(selectMatch[1]);
  const rawSelect = selectMatch[2].trim();
  const baseRef = parseTableRef(selectMatch[3]);
  let rest = selectMatch[4].trim();

  const baseTable = db[baseRef.table];
  if (!baseTable) {
    return { ok: false, columns: [], rows: [], rowCount: 0, message: `Table '${baseRef.table}' does not exist.`, error: `Table '${baseRef.table}' not found` };
  }

  // Collect JOINs
  const joinRegex = new RegExp(
    `^(LEFT|INNER)?\\s*JOIN\\s+([a-zA-Z_][a-zA-Z0-9_]*${aliasPattern})\\s+ON\\s+([a-zA-Z0-9_.]+)\\s*=\\s*([a-zA-Z0-9_.]+)`,
    'i',
  );
  let workingRows: Row[] = baseTable.rows.map((r) => qualifyRow(baseRef.alias, r));
  const baseDisplayCols = [...baseTable.columns];

  while (joinRegex.test(rest)) {
    const jm = rest.match(joinRegex)!;
    const joinType = (jm[1] ?? 'INNER').toUpperCase();
    const joinRef = parseTableRef(jm[2]);
    const leftKey = jm[3];
    const rightKey = jm[4];
    const rightTable = db[joinRef.table];
    if (!rightTable) {
      return { ok: false, columns: [], rows: [], rowCount: 0, message: `Join table '${joinRef.table}' not found.`, error: `Table '${joinRef.table}' not found` };
    }
    const nextRows: Row[] = [];
    for (const lr of workingRows) {
      let matched = false;
      for (const rawRr of rightTable.rows) {
        const rr = qualifyRow(joinRef.alias, rawRr);
        const mergedProbe: Row = { ...rr, ...lr };
        // Evaluate leftKey and rightKey unambiguously
        const lVal = leftKey.toLowerCase().startsWith(joinRef.alias + '.') ? lookupField(rr, leftKey) : lookupField(lr, leftKey);
        const rVal = rightKey.toLowerCase().startsWith(joinRef.alias + '.') ? lookupField(rr, rightKey) : lookupField(mergedProbe, rightKey);
        if (lVal !== null && rVal !== null && String(lVal) === String(rVal)) {
          matched = true;
          nextRows.push({ ...lr, ...rr });
        }
      }
      if (!matched && joinType === 'LEFT') {
        const nullRight: Row = {};
        for (const c of rightTable.columns) {
          nullRight[`${joinRef.alias}.${c.toLowerCase()}`] = null;
          if (!(c.toLowerCase() in lr)) nullRight[c.toLowerCase()] = null;
        }
        nextRows.push({ ...lr, ...nullRight });
      }
    }
    workingRows = nextRows;
    for (const c of rightTable.columns) {
      if (!baseDisplayCols.includes(c)) baseDisplayCols.push(c);
    }
    rest = rest.slice(jm[0].length).trim();
  }

  // Extract LIMIT, ORDER BY, HAVING, GROUP BY, WHERE from end to start
  let limitVal: number | null = null;
  const limitMatch = rest.match(/\bLIMIT\s+(\d+)\s*$/i);
  if (limitMatch) {
    limitVal = Math.max(0, Number(limitMatch[1]));
    rest = rest.slice(0, limitMatch.index).trim();
  }

  let orderClause = '';
  const orderMatch = rest.match(/\bORDER\s+BY\s+([\s\S]+)$/i);
  if (orderMatch) {
    orderClause = orderMatch[1].trim();
    rest = rest.slice(0, orderMatch.index).trim();
  }

  let havingClause = '';
  const havingMatch = rest.match(/\bHAVING\s+([\s\S]+)$/i);
  if (havingMatch) {
    havingClause = havingMatch[1].trim();
    rest = rest.slice(0, havingMatch.index).trim();
  }

  let groupClause = '';
  const groupMatch = rest.match(/\bGROUP\s+BY\s+([\s\S]+)$/i);
  if (groupMatch) {
    groupClause = groupMatch[1].trim();
    rest = rest.slice(0, groupMatch.index).trim();
  }

  let whereClause = '';
  const whereMatch = rest.match(/^WHERE\s+([\s\S]+)$/i);
  if (whereMatch) {
    whereClause = whereMatch[1].trim();
  }

  // Apply WHERE
  if (whereClause) {
    workingRows = workingRows.filter((r) => evaluateWhere(r, whereClause));
  }

  // Parse SELECT list
  const rawItems = rawSelect === '*' ? baseDisplayCols : splitTopLevelCommas(rawSelect);
  const parsedItems = rawItems.map((raw) => {
    const asMatch = raw.match(/^([\s\S]+?)\s+AS\s+([a-zA-Z_][a-zA-Z0-9_]*)$/i);
    if (asMatch) return { expr: asMatch[1].trim(), label: asMatch[2].trim() };
    const bare = raw.includes('.') && !/\(/.test(raw) ? raw.split('.').pop()! : raw.trim();
    return { expr: raw.trim(), label: bare };
  });

  let projectedRows: Row[] = [];
  const outCols = parsedItems.map((p) => p.label);

  if (groupClause || hasAggregate(parsedItems.map((p) => p.expr))) {
    const groupCols = groupClause ? splitTopLevelCommas(groupClause) : [];
    const buckets = new Map<string, Row[]>();
    if (groupCols.length === 0) {
      buckets.set('__all__', workingRows);
    } else {
      for (const r of workingRows) {
        const key = groupCols.map((gc) => String(lookupField(r, gc) ?? 'NULL')).join('||');
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key)!.push(r);
      }
    }

    for (const bucketRows of buckets.values()) {
      const outRow: Row = {};
      for (const p of parsedItems) {
        if (/\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(p.expr)) {
          outRow[p.label] = computeAggregate(bucketRows, p.expr);
        } else {
          outRow[p.label] = lookupField(bucketRows[0], p.expr);
        }
      }
      if (havingClause) {
        // Resolve aggregates in HAVING clause directly against bucketRows
        const resolvedHaving = havingClause.replace(
          /\b(COUNT|SUM|AVG|MIN|MAX)\s*\(\s*[^)]+\s*\)/gi,
          (aggExpr) => String(computeAggregate(bucketRows, aggExpr)),
        );
        const hMatch = resolvedHaving.match(/^([0-9.]+|[a-zA-Z_][a-zA-Z0-9_]*)\s*(=|!=|<>|<=|>=|<|>)\s*([0-9.]+|'[^']*')$/);
        if (hMatch) {
          const lv = isNaN(Number(hMatch[1])) ? Number(lookupField(outRow, hMatch[1]) ?? 0) : Number(hMatch[1]);
          const rv = Number(unquote(hMatch[3]));
          const op = hMatch[2];
          const pass =
            op === '=' ? lv === rv :
            op === '!=' || op === '<>' ? lv !== rv :
            op === '<' ? lv < rv :
            op === '>' ? lv > rv :
            op === '<=' ? lv <= rv :
            op === '>=' ? lv >= rv : true;
          if (!pass) continue;
        }
      }
      projectedRows.push(outRow);
    }
  } else {
    projectedRows = workingRows.map((r) => {
      const outRow: Row = {};
      for (const p of parsedItems) {
        outRow[p.label] = lookupField(r, p.expr);
      }
      return outRow;
    });
  }

  // DISTINCT
  if (isDistinct) {
    const seen = new Set<string>();
    projectedRows = projectedRows.filter((r) => {
      const sig = JSON.stringify(r);
      if (seen.has(sig)) return false;
      seen.add(sig);
      return true;
    });
  }

  // ORDER BY
  if (orderClause) {
    const orderItems = splitTopLevelCommas(orderClause).map((oi) => {
      const m = oi.trim().match(/^(.+?)(?:\s+(ASC|DESC))?$/i);
      return { col: (m?.[1] ?? oi).trim(), dir: (m?.[2] ?? 'ASC').toUpperCase() };
    });
    projectedRows.sort((a, b) => {
      for (const oi of orderItems) {
        const av = lookupField(a, oi.col);
        const bv = lookupField(b, oi.col);
        let cmp = 0;
        if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
        else cmp = String(av ?? '').localeCompare(String(bv ?? ''));
        if (cmp !== 0) return oi.dir === 'DESC' ? -cmp : cmp;
      }
      return 0;
    });
  }

  // LIMIT
  if (limitVal !== null) {
    projectedRows = projectedRows.slice(0, limitVal);
  }

  return {
    ok: true,
    columns: outCols,
    rows: projectedRows,
    rowCount: projectedRows.length,
    message: `Returned ${projectedRows.length} row(s).`,
  };
}
