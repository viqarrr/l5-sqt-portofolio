const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

const BASE = 'http://127.0.0.1:3000';
const PWD = 'TixNusaTest123!';

async function api(method, urlPath, { token, headers = {}, body } = {}) {
  const h = { 'Content-Type': 'application/json', ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  const start = process.hrtime.bigint();
  let status = 0;
  try {
    const res = await fetch(BASE + urlPath, {
      method,
      headers: h,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    status = res.status;
    const json = await res.json().catch(() => ({}));
    return { status, body: json, ms: Number(process.hrtime.bigint() - start) / 1e6 };
  } catch (err) {
    return { status: 0, body: { error: err.message }, ms: Number(process.hrtime.bigint() - start) / 1e6 };
  }
}

function checkInvariants() {
  try {
    execSync('node scripts/verify-invariants.js', { cwd: path.resolve('app'), stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

function computeStats(samples, durationSec) {
  const lats = samples.map(s => s.ms).sort((a, b) => a - b);
  const n = lats.length || 1;
  const avg = lats.reduce((a, b) => a + b, 0) / n;
  const median = lats[Math.floor(n * 0.5)] || 0;
  const p90 = lats[Math.floor(n * 0.9)] || 0;
  const p95 = lats[Math.floor(n * 0.95)] || 0;
  const unexpected5xx = samples.filter(s => s.status === 0 || s.status >= 500).length;
  const bizRejects = samples.filter(s => s.status === 409 || s.status === 400).length;
  const successes = samples.filter(s => s.status >= 200 && s.status < 300).length;
  return {
    totalRequests: samples.length,
    successes,
    businessRejections: bizRejects,
    unexpectedErrors: unexpected5xx,
    unexpectedErrorRatePct: +((unexpected5xx / n) * 100).toFixed(2),
    throughputRps: +(samples.length / durationSec).toFixed(2),
    avgMs: +avg.toFixed(2),
    medianMs: +median.toFixed(2),
    p90Ms: +p90.toFixed(2),
    p95Ms: +p95.toFixed(2),
  };
}

async function runSteadyLoad(concurrency, durationMs, tokens) {
  const samples = [];
  const memSnapshots = [];
  const endAt = Date.now() + durationMs;
  const sampler = setInterval(() => {
    memSnapshots.push({
      freeMemMb: Math.round(os.freemem() / 1048576),
      loadAvg1m: os.loadavg()[0],
    });
  }, 2000);

  let idx = 0;
  async function worker(workerId) {
    while (Date.now() < endAt) {
      const i = (idx++) % tokens.length;
      const t = tokens[i];
      const r1 = await api('GET', '/api/events');
      samples.push(r1);
      const r2 = await api('POST', '/api/bookings', {
        token: t,
        headers: { 'Idempotency-Key': `perf-${workerId}-${idx}` },
        body: { category_id: 'CAT-001', quantity: 1 },
      });
      samples.push(r2);
      if (r2.status === 201 && r2.body.booking_id) {
        const r3 = await api('POST', `/api/bookings/${r2.body.booking_id}/pay`, {
          token: t,
          headers: { 'Idempotency-Key': `perf-p-${workerId}-${idx}` },
          body: { amount: 250000 },
        });
        samples.push(r3);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, (_, w) => worker(w)));
  clearInterval(sampler);
  return { samples, memSnapshots };
}

(async () => {
  const adminToken = (await api('POST', '/api/auth/login', { body: { username: 'admin', password: PWD } })).body.token;
  await api('POST', '/api/admin/reset-seed', { token: adminToken });

  const tokens = [];
  for (let i = 1; i <= 150; i++) {
    const r = await api('POST', '/api/auth/login', { body: { username: `usr-${String(i).padStart(3, '0')}`, password: PWD } });
    tokens.push(r.body.token);
  }

  const report = {};

  // TC-037: Baseline (2 concurrent users, 10s)
  await api('POST', '/api/admin/reset-seed', { token: adminToken });
  const baseRun = await runSteadyLoad(2, 10000, tokens);
  report.TC037_Baseline = { ...computeStats(baseRun.samples, 10), invariantsPass: checkInvariants(), memSnapshots: baseRun.memSnapshots };
  console.log('TC-037 Baseline:', JSON.stringify(report.TC037_Baseline));

  // TC-038: Load (15 concurrent users, 15s)
  await api('POST', '/api/admin/reset-seed', { token: adminToken });
  const loadRun = await runSteadyLoad(15, 15000, tokens);
  report.TC038_Load = { ...computeStats(loadRun.samples, 15), invariantsPass: checkInvariants(), memSnapshots: loadRun.memSnapshots };
  console.log('TC-038 Load:', JSON.stringify(report.TC038_Load));

  // TC-039: Stress (step-up 10 -> 25 -> 50 -> 80, 8s each)
  await api('POST', '/api/admin/reset-seed', { token: adminToken });
  const stressSteps = [];
  for (const c of [10, 25, 50, 80]) {
    const s = await runSteadyLoad(c, 8000, tokens);
    stressSteps.push({ concurrency: c, ...computeStats(s.samples, 8) });
  }
  report.TC039_Stress = { steps: stressSteps, invariantsPass: checkInvariants() };
  console.log('TC-039 Stress:', JSON.stringify(report.TC039_Stress));

  // TC-040: Spike (3 users 8s -> 60 users 8s -> 3 users 10s recovery)
  await api('POST', '/api/admin/reset-seed', { token: adminToken });
  const pre = await runSteadyLoad(3, 8000, tokens);
  const spike = await runSteadyLoad(60, 8000, tokens);
  const post = await runSteadyLoad(3, 10000, tokens);
  report.TC040_Spike = {
    preSpike: computeStats(pre.samples, 8),
    duringSpike: computeStats(spike.samples, 8),
    postSpikeRecovery: computeStats(post.samples, 10),
    invariantsPass: checkInvariants(),
  };
  console.log('TC-040 Spike:', JSON.stringify(report.TC040_Spike));

  await api('POST', '/api/admin/reset-seed', { token: adminToken });
  fs.writeFileSync('evidence/performance/load-stress-spike-results.json', JSON.stringify(report, null, 2));
})();
