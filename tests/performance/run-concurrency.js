const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const BASE = 'http://127.0.0.1:3000';
const PWD = 'TixNusaTest123!';
const R = 20; // Repetitions per concurrency test case

async function api(method, urlPath, { token, headers = {}, body } = {}) {
  const h = { 'Content-Type': 'application/json', ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  const start = process.hrtime.bigint();
  const res = await fetch(BASE + urlPath, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* raw */ }
  return { status: res.status, body: json ?? text, ms };
}

function checkInvariants() {
  try {
    execSync('node scripts/verify-invariants.js', { cwd: path.resolve('app'), stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

async function loginAll(adminToken, count = 50) {
  const tokens = [];
  for (let i = 1; i <= count; i++) {
    const u = `usr-${String(i).padStart(3, '0')}`;
    const r = await api('POST', '/api/auth/login', { body: { username: u, password: PWD } });
    tokens.push(r.body.token);
  }
  return tokens;
}

async function reset(adminToken, mode = 'safe', holdSec = 60, gwOutcome = 'SUCCESS', delayMs = 0) {
  await api('POST', '/api/admin/reset-seed', { token: adminToken });
  await api('POST', '/api/admin/config', { token: adminToken, body: { concurrencyMode: mode, holdDurationSeconds: holdSec } });
  await api('POST', '/api/admin/mock-gateway', { token: adminToken, body: { outcome: gwOutcome, delayMs } });
}

(async () => {
  const adminToken = (await api('POST', '/api/auth/login', { body: { username: 'admin', password: PWD } })).body.token;
  await reset(adminToken, 'safe', 60, 'SUCCESS', 0);
  const tokens = await loginAll(adminToken, 50);

  // 1. Controlled Race Reproduction Demo (OI-13): TC-025 in UNSAFE mode (5 runs)
  const unsafeRuns = [];
  for (let run = 1; run <= 5; run++) {
    await reset(adminToken, 'unsafe', 60);
    const res = await Promise.all(
      tokens.slice(0, 10).map((t, i) =>
        api('POST', '/api/bookings', { token: t, headers: { 'Idempotency-Key': `u-${run}-${i}` }, body: { category_id: 'CAT-003', quantity: 1 } })
      )
    );
    const succ = res.filter(r => r.status === 201).length;
    const err500 = res.filter(r => r.status >= 500).length;
    const inv = checkInvariants();
    unsafeRuns.push({ run, succ, err500, inv });
  }
  fs.writeFileSync('evidence/performance/unsafe-mode-demo.json', JSON.stringify(unsafeRuns, null, 2));
  console.log('UNSAFE mode demo (TC-025 x5):', JSON.stringify(unsafeRuns));

  // 2. Full Safe-Mode Concurrency Suite (TC-025..TC-036, R=20 each = 240 runs)
  const summary = [];
  const runRows = [];

  async function execConcurrency(tcId, expectedSucc, threads, runFn) {
    let passCount = 0;
    const latencies = [];
    for (let run = 1; run <= R; run++) {
      const r = await runFn(run);
      const invOk = checkInvariants();
      const ok = r.pass && invOk;
      if (ok) passCount++;
      latencies.push(...r.latencies);
      runRows.push({
        tcId,
        run,
        threads,
        succActual: r.succ,
        rejActual: r.rej,
        succExpected: expectedSucc,
        invOk: invOk ? 'Y' : 'N',
        result: ok ? 'Pass' : 'Fail',
        note: r.note || '',
      });
    }
    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.floor(latencies.length * 0.95)] || 0;
    const avg = latencies.reduce((a, b) => a + b, 0) / (latencies.length || 1);
    const item = { tcId, runs: R, passedRuns: passCount, status: passCount === R ? 'Pass' : 'Fail', avgMs: +avg.toFixed(2), p95Ms: +p95.toFixed(2) };
    summary.push(item);
    console.log(`${tcId}: ${item.status} (${passCount}/${R}) | avg=${item.avgMs}ms, p95=${item.p95Ms}ms`);
  }

  // TC-025: 10 threads -> CAT-003 (stock 1) qty=1
  await execConcurrency('TC-025', 1, 10, async (run) => {
    await reset(adminToken, 'safe');
    const res = await Promise.all(tokens.slice(0, 10).map((t, i) =>
      api('POST', '/api/bookings', { token: t, headers: { 'Idempotency-Key': `25-${run}-${i}` }, body: { category_id: 'CAT-003', quantity: 1 } })
    ));
    const succ = res.filter(r => r.status === 201).length;
    const rej = res.filter(r => r.status === 409).length;
    return { succ, rej, pass: succ === 1 && rej === 9, latencies: res.map(r => r.ms) };
  });

  // TC-026: 20 threads -> CAT-004 (stock 5) qty=1
  await execConcurrency('TC-026', 5, 20, async (run) => {
    await reset(adminToken, 'safe');
    const res = await Promise.all(tokens.slice(0, 20).map((t, i) =>
      api('POST', '/api/bookings', { token: t, headers: { 'Idempotency-Key': `26-${run}-${i}` }, body: { category_id: 'CAT-004', quantity: 1 } })
    ));
    const succ = res.filter(r => r.status === 201).length;
    const rej = res.filter(r => r.status === 409).length;
    return { succ, rej, pass: succ === 5 && rej === 15, latencies: res.map(r => r.ms) };
  });

  // TC-027: 10 threads -> CAT-004 (stock 5) qty=2
  await execConcurrency('TC-027', 2, 10, async (run) => {
    await reset(adminToken, 'safe');
    const res = await Promise.all(tokens.slice(0, 10).map((t, i) =>
      api('POST', '/api/bookings', { token: t, headers: { 'Idempotency-Key': `27-${run}-${i}` }, body: { category_id: 'CAT-004', quantity: 2 } })
    ));
    const succ = res.filter(r => r.status === 201).length;
    const rej = res.filter(r => r.status === 409).length;
    return { succ, rej, pass: succ === 2 && rej === 8, latencies: res.map(r => r.ms) };
  });

  // TC-028: 50 threads -> CAT-001 (stock 100) qty=4
  await execConcurrency('TC-028', 25, 50, async (run) => {
    await reset(adminToken, 'safe');
    const res = await Promise.all(tokens.slice(0, 50).map((t, i) =>
      api('POST', '/api/bookings', { token: t, headers: { 'Idempotency-Key': `28-${run}-${i}` }, body: { category_id: 'CAT-001', quantity: 4 } })
    ));
    const succ = res.filter(r => r.status === 201).length;
    const rej = res.filter(r => r.status === 409).length;
    return { succ, rej, pass: succ === 25 && rej === 25, latencies: res.map(r => r.ms) };
  });

  // TC-029: 20 threads reserve + pay -> CAT-002 (stock 10) qty=1
  await execConcurrency('TC-029', 10, 20, async (run) => {
    await reset(adminToken, 'safe');
    const res = await Promise.all(tokens.slice(0, 20).map(async (t, i) => {
      const b = await api('POST', '/api/bookings', { token: t, headers: { 'Idempotency-Key': `29b-${run}-${i}` }, body: { category_id: 'CAT-002', quantity: 1 } });
      if (b.status !== 201) return b;
      return api('POST', `/api/bookings/${b.body.booking_id}/pay`, { token: t, headers: { 'Idempotency-Key': `29p-${run}-${i}` }, body: { amount: 750000 } });
    }));
    const succ = res.filter(r => r.status === 200).length;
    const rej = res.filter(r => r.status === 409).length;
    return { succ, rej, pass: succ === 10 && rej === 10, latencies: res.map(r => r.ms) };
  });

  // TC-030: 10 threads concurrent cancel on same booking
  await execConcurrency('TC-030', 1, 10, async (run) => {
    await reset(adminToken, 'safe');
    const b = await api('POST', '/api/bookings', { token: tokens[0], body: { category_id: 'CAT-001', quantity: 2 } });
    const res = await Promise.all(Array.from({ length: 10 }, () =>
      api('POST', `/api/bookings/${b.body.booking_id}/cancel`, { token: tokens[0] })
    ));
    const succ = res.filter(r => r.status === 200).length;
    const rej = res.filter(r => r.status === 409).length;
    return { succ, rej, pass: succ === 1 && rej === 9, latencies: res.map(r => r.ms) };
  });

  // TC-031: Cancel racing with expiration (hold=1s, offset 900..1100ms)
  await execConcurrency('TC-031', 1, 1, async (run) => {
    await reset(adminToken, 'safe', 1);
    const b = await api('POST', '/api/bookings', { token: tokens[0], body: { category_id: 'CAT-001', quantity: 2 } });
    const delay = 850 + (run * 15);
    await new Promise(r => setTimeout(r, delay));
    const c = await api('POST', `/api/bookings/${b.body.booking_id}/cancel`, { token: tokens[0] });
    await new Promise(r => setTimeout(r, 400));
    const g = await api('GET', `/api/bookings/${b.body.booking_id}`, { token: tokens[0] });
    const finalStatus = g.body.booking.status;
    const succ = c.status === 200 ? 1 : 0;
    const rej = c.status === 409 ? 1 : 0;
    return { succ, rej, pass: ['CANCELLED', 'EXPIRED'].includes(finalStatus), latencies: [c.ms], note: `offset=${delay}ms->${finalStatus}` };
  });

  // TC-032: Payment success racing with expiration (hold=1s, gateway delay 850..1150ms)
  await execConcurrency('TC-032', 1, 1, async (run) => {
    const gwDelay = 850 + (run * 15);
    await reset(adminToken, 'safe', 1, 'SUCCESS', gwDelay);
    const b = await api('POST', '/api/bookings', { token: tokens[0], body: { category_id: 'CAT-004', quantity: 1 } });
    const p = await api('POST', `/api/bookings/${b.body.booking_id}/pay`, { token: tokens[0], body: { amount: 300000 } });
    const g = await api('GET', `/api/bookings/${b.body.booking_id}`, { token: tokens[0] });
    const finalStatus = g.body.booking.status;
    const succ = p.status === 200 ? 1 : 0;
    const rej = p.status === 409 ? 1 : 0;
    return { succ, rej, pass: ['CONFIRMED', 'EXPIRED'].includes(finalStatus), latencies: [p.ms], note: `gwDelay=${gwDelay}ms->${finalStatus}` };
  });

  // TC-033: Concurrent duplicate booking with same idempotency key
  await execConcurrency('TC-033', 10, 10, async (run) => {
    await reset(adminToken, 'safe');
    const res = await Promise.all(Array.from({ length: 10 }, () =>
      api('POST', '/api/bookings', { token: tokens[9], headers: { 'Idempotency-Key': `K2-${run}` }, body: { category_id: 'CAT-001', quantity: 1 } })
    ));
    const ids = new Set(res.filter(r => r.status === 201).map(r => r.body.booking_id));
    const succ = res.filter(r => r.status === 201).length;
    return { succ, rej: 10 - succ, pass: succ === 10 && ids.size === 1, latencies: res.map(r => r.ms) };
  });

  // TC-034: Concurrent duplicate payment with same idempotency key
  await execConcurrency('TC-034', 10, 10, async (run) => {
    await reset(adminToken, 'safe');
    const b = await api('POST', '/api/bookings', { token: tokens[0], body: { category_id: 'CAT-001', quantity: 1 } });
    const res = await Promise.all(Array.from({ length: 10 }, () =>
      api('POST', `/api/bookings/${b.body.booking_id}/pay`, { token: tokens[0], headers: { 'Idempotency-Key': `P2-${run}` }, body: { amount: 250000 } })
    ));
    const pids = new Set(res.filter(r => r.status === 200).map(r => r.body.payment_id));
    const succ = res.filter(r => r.status === 200).length;
    return { succ, rej: 10 - succ, pass: succ === 10 && pids.size === 1, latencies: res.map(r => r.ms) };
  });

  // TC-035: Concurrent payments with different keys on same booking
  await execConcurrency('TC-035', 1, 10, async (run) => {
    await reset(adminToken, 'safe');
    const b = await api('POST', '/api/bookings', { token: tokens[0], body: { category_id: 'CAT-001', quantity: 2 } });
    const res = await Promise.all(Array.from({ length: 10 }, (_, i) =>
      api('POST', `/api/bookings/${b.body.booking_id}/pay`, { token: tokens[0], headers: { 'Idempotency-Key': `35-${run}-${i}` }, body: { amount: 500000 } })
    ));
    const succ = res.filter(r => r.status === 200).length;
    const rej = res.filter(r => r.status === 409).length;
    return { succ, rej, pass: succ === 1 && rej === 9, latencies: res.map(r => r.ms) };
  });

  // TC-036: Concurrent reservations by same user on same category (BR-13)
  await execConcurrency('TC-036', 1, 10, async (run) => {
    await reset(adminToken, 'safe');
    const res = await Promise.all(Array.from({ length: 10 }, (_, i) =>
      api('POST', '/api/bookings', { token: tokens[10], headers: { 'Idempotency-Key': `36-${run}-${i}` }, body: { category_id: 'CAT-001', quantity: 1 } })
    ));
    const succ = res.filter(r => r.status === 201).length;
    const rej = res.filter(r => r.status === 409).length;
    return { succ, rej, pass: succ === 1 && rej === 9, latencies: res.map(r => r.ms) };
  });

  await reset(adminToken, 'safe', 60, 'SUCCESS', 0);
  fs.writeFileSync('evidence/performance/concurrency-summary.json', JSON.stringify(summary, null, 2));
  fs.writeFileSync('evidence/performance/concurrency-runs.json', JSON.stringify(runRows, null, 2));
  console.log('All 240 concurrency runs completed.');
})();
