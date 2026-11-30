const fs = require('fs');
const path = require('path');

const BASE = 'http://127.0.0.1:3000';
const PWD = 'TixNusaTest123!';

async function req(method, urlPath, { token, headers = {}, rawBody, body } = {}) {
  const h = { 'Content-Type': 'application/json', ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  const res = await fetch(BASE + urlPath, {
    method,
    headers: h,
    body: rawBody !== undefined ? rawBody : (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* raw */ }
  const respHeaders = {};
  res.headers.forEach((v, k) => { respHeaders[k] = v; });
  return { status: res.status, headers: respHeaders, body: json ?? text };
}

(async () => {
  const adminToken = (await req('POST', '/api/auth/login', { body: { username: 'admin', password: PWD } })).body.token;
  await req('POST', '/api/admin/reset-seed', { token: adminToken });

  const u1 = (await req('POST', '/api/auth/login', { body: { username: 'usr-001', password: PWD } })).body.token;
  const u2 = (await req('POST', '/api/auth/login', { body: { username: 'usr-002', password: PWD } })).body.token;

  const results = [];

  // SEC-001: Auth bypass / forged JWT
  const noAuth = await req('GET', '/api/bookings');
  const badJwt = await req('GET', '/api/bookings', { token: 'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyX2lkIjoiVVNSLTAwMSJ9.forged' });
  results.push({
    id: 'SEC-001',
    pass: noAuth.status === 401 && badJwt.status === 401,
    actual: `noAuth=${noAuth.status}, forgedJwt=${badJwt.status}`,
    evidence: { noAuth, badJwt },
  });

  // SEC-002: Privilege escalation on register
  const reg = await req('POST', '/api/auth/register', { body: { username: 'sec_test_user', password: 'Password123!', role: 'ADMIN' } });
  const regTok = (await req('POST', '/api/auth/login', { body: { username: 'sec_test_user', password: 'Password123!' } })).body.token;
  const admTry = await req('POST', '/api/admin/reset-seed', { token: regTok });
  results.push({
    id: 'SEC-002',
    pass: reg.status === 201 && reg.body.user.role === 'USER' && admTry.status === 403,
    actual: `registered_role=${reg.body.user.role}, admin_endpoint=${admTry.status}`,
    evidence: { reg, admTry },
  });

  // SEC-003: IDOR across users
  const b1 = await req('POST', '/api/bookings', { token: u1, body: { category_id: 'CAT-001', quantity: 1 } });
  const bid = b1.body.booking_id;
  const idorGet = await req('GET', `/api/bookings/${bid}`, { token: u2 });
  const idorPay = await req('POST', `/api/bookings/${bid}/pay`, { token: u2, body: { amount: 250000 } });
  const idorCancel = await req('POST', `/api/bookings/${bid}/cancel`, { token: u2 });
  const idorTickets = await req('GET', `/api/bookings/${bid}/tickets`, { token: u2 });
  results.push({
    id: 'SEC-003',
    pass: [idorGet.status, idorPay.status, idorCancel.status, idorTickets.status].every(s => s === 403),
    actual: `GET=${idorGet.status}, PAY=${idorPay.status}, CANCEL=${idorCancel.status}, TICKETS=${idorTickets.status}`,
    evidence: { idorGet, idorPay, idorCancel, idorTickets },
  });

  // SEC-004: Vertical access control
  const vReset = await req('POST', '/api/admin/reset-seed', { token: u1 });
  const vCfg = await req('POST', '/api/admin/config', { token: u1, body: { concurrencyMode: 'unsafe' } });
  const vAudit = await req('GET', '/api/admin/audit-logs', { token: u1 });
  results.push({
    id: 'SEC-004',
    pass: vReset.status === 403 && vCfg.status === 403 && vAudit.status === 403,
    actual: `reset=${vReset.status}, config=${vCfg.status}, audit=${vAudit.status}`,
    evidence: { vReset, vCfg, vAudit },
  });

  // SEC-005: Payment amount tampering
  const p0 = await req('POST', `/api/bookings/${bid}/pay`, { token: u1, body: { amount: 0 } });
  const pNeg = await req('POST', `/api/bookings/${bid}/pay`, { token: u1, body: { amount: -100 } });
  const p1 = await req('POST', `/api/bookings/${bid}/pay`, { token: u1, body: { amount: 1 } });
  results.push({
    id: 'SEC-005',
    pass: p0.status === 400 && pNeg.status === 400 && p1.status === 400,
    actual: `amount_0=${p0.status}, amount_-100=${pNeg.status}, amount_1=${p1.status}`,
    evidence: { p0, pNeg, p1 },
  });

  // SEC-006: SQL injection
  const sqliLogin = await req('POST', '/api/auth/login', { body: { username: "' OR 1=1 --", password: 'x' } });
  const sqliEvent = await req('GET', "/api/events/EVT-001'%20OR%20'1'='1");
  results.push({
    id: 'SEC-006',
    pass: sqliLogin.status === 401 && sqliEvent.status === 404,
    actual: `sqli_login=${sqliLogin.status}, sqli_event=${sqliEvent.status}`,
    evidence: { sqliLogin, sqliEvent },
  });

  // SEC-007: XSS payload handling & DOM safety
  const xssEv = await req('POST', '/api/admin/events', { token: adminToken, body: { name: '<script>alert(1)</script>', venue: 'Test', event_date: '2026-12-31T00:00:00Z' } });
  const appJsSource = fs.readFileSync(path.resolve('app/public/app.js'), 'utf8');
  const usesInnerHtml = appJsSource.includes('innerHTML');
  results.push({
    id: 'SEC-007',
    pass: xssEv.status === 201 && !usesInnerHtml,
    actual: `event_created=${xssEv.status}, frontend_uses_innerHTML=${usesInnerHtml} (uses textContent)`,
    evidence: { xssEv, usesInnerHtml },
  });

  // SEC-008: Error disclosure & security headers
  const badJson = await req('POST', '/api/bookings', { token: u1, rawBody: '{bad' });
  const bigBody = await req('POST', '/api/bookings', { token: u1, body: { category_id: 'CAT-001', quantity: 1, pad: 'A'.repeat(80000) } });
  const health = await req('GET', '/api/health');
  const hasStack = JSON.stringify(badJson.body).includes('SyntaxError:') || JSON.stringify(badJson.body).includes('at ');
  const xPoweredBy = health.headers['x-powered-by'] || null;
  const csp = health.headers['content-security-policy'] || null;
  const xcto = health.headers['x-content-type-options'] || null;
  results.push({
    id: 'SEC-008',
    pass: badJson.status === 400 && bigBody.status === 413 && !hasStack && !xPoweredBy,
    actual: `badJson=${badJson.status}, bigBody=${bigBody.status}, stackLeak=${hasStack}, x-powered-by=${xPoweredBy}, CSP=${csp}, XCTO=${xcto}`,
    evidence: { badJson: badJson.status, bigBody: bigBody.status, headers: health.headers },
  });

  await req('POST', '/api/admin/reset-seed', { token: adminToken });

  fs.writeFileSync('evidence/security/security-results.json', JSON.stringify(results, null, 2));
  for (const r of results) {
    console.log(`${r.id}: ${r.pass ? 'Pass' : 'Fail'} | ${r.actual}`);
  }
})();
