const fs = require('fs');
const path = require('path');
const { getDb } = require('../src/db/database');

const sqlPath = path.join(__dirname, '..', 'src', 'db', 'invariants.sql');
const rawSql = fs.readFileSync(sqlPath, 'utf8');

const cleanedSql = rawSql.replace(/--.*$/gm, '');
const statements = cleanedSql
  .split(';')
  .map((s) => s.trim())
  .filter((s) => s.length > 0);

const db = getDb();
let totalViolations = 0;

for (const stmt of statements) {
  const rows = db.prepare(stmt).all();
  if (rows.length > 0) {
    totalViolations += rows.length;
    console.error('VIOLATION:', JSON.stringify(rows));
  }
}

if (totalViolations === 0) {
  console.log(`PASS: All ${statements.length} invariant checks returned 0 violations.`);
  process.exit(0);
} else {
  console.error(`FAIL: ${totalViolations} invariant violation(s) detected.`);
  process.exit(1);
}
