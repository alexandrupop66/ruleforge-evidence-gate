// Browser-level tests of the Stage 2 workflow against the SIMULATION HARNESS (fake models only).
// Usage: `npm run dev` in one terminal, then `node tests/browser/run-harness.mjs` (Node >= 22, Chrome installed).
// Env: CHROME_PATH (default: Windows Chrome), APP_ORIGIN (default http://localhost:5173).
// Launches a throwaway headless Chrome profile, blocks downloads, asserts DOM state and that no
// request leaves localhost. The real page (index.html) is only loaded, never clicked.
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ORIGIN = process.env.APP_ORIGIN ?? 'http://localhost:5173';
const HARNESS = `${ORIGIN}/tests/browser/harness.html`;
const PORT = 9335;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = await mkdtemp(join(tmpdir(), 'ruleforge-harness-'));
const chrome = spawn(CHROME, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--headless=new', '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });

let page;
for (let i = 0; i < 60 && !page; i++) {
  try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch { /* starting */ }
  if (!page) await sleep(250);
}
if (!page) { console.error('Chrome did not start'); process.exit(2); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let nextId = 0;
const pending = new Map();
let requests = [];
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  else if (msg.method === 'Network.requestWillBeSent') requests.push(msg.params.request.url);
};
const send = (method, params = {}) => new Promise((res) => { const id = ++nextId; pending.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
  return r.result.result.value;
};
await send('Network.enable');
await send('Page.enable');

const STATE = `(() => {
  const t = (id) => { const e = document.getElementById(id); return e ? e.textContent.trim() : null; };
  const b = (id) => { const e = document.getElementById(id); return e ? (e.disabled ? 'disabled' : 'enabled') : 'absent'; };
  const alert = document.querySelector('.err[role=alert]');
  return JSON.stringify({
    status: { prep: t('status-prep'), diag: t('status-diag'), gen: t('status-gen'), gate: t('status-gate') },
    btn: { prep: b('btn-prep'), diag: b('btn-diag'), gen: b('btn-gen'), gate: b('btn-gate'), exportDiag: b('btn-export-diag'), exportVal: b('btn-export-val') },
    badge: t('source-badge'), busy: !!document.querySelector('.busy'), error: alert ? alert.textContent : null,
    sim: !!document.querySelector('.err[role=note]'), body: document.body.innerText, harness: window.__harness || null });
})()`;
const CAPTURE = `window.__exports = []; URL.createObjectURL = (b) => { window.__exports.push(b); return 'blob:captured'; };
  URL.revokeObjectURL = () => {}; HTMLAnchorElement.prototype.click = function () {}; true`;

const results = [];
let current = '';
const check = (cond, label) => results.push({ scenario: current, label, pass: !!cond });
const state = async () => JSON.parse(await evaluate(STATE));
const click = (id) => evaluate(`document.getElementById('${id}').click(); true`);
async function idle() {
  for (let i = 0; i < 300; i++) { if (!(await state()).busy) return; await sleep(50); }
  throw new Error('timeout waiting for idle');
}
const step = async (id) => { await click(id); await sleep(10); await idle(); return state(); };
async function lastExport() {
  return JSON.parse(await evaluate(`window.__exports.length ? window.__exports[window.__exports.length - 1].text() : Promise.resolve('null')`));
}
async function open(url) {
  requests = [];
  await send('Page.navigate', { url });
  for (let i = 0; i < 100; i++) { await sleep(100); try { if (await evaluate(`!!document.getElementById('status-prep')`)) break; } catch { /* loading */ } }
  await evaluate(CAPTURE);
}
const external = () => requests.filter((u) => !u.startsWith(ORIGIN) && !u.startsWith('data:') && !u.startsWith('blob:'));

async function scenario(name, query, fn) {
  current = name;
  try { await open(HARNESS + query); await fn(); }
  catch (e) { check(false, `threw: ${e.message}`); }
  check(external().length === 0, `no request left ${ORIGIN} (${external().length})`);
}

// ---------------------------------------------------------------- scenarios
await scenario('S1 happy path: 3 Nano errors, 2 candidates, candidate 1 improves', '?delay=60', async () => {
  let s = await state();
  check(s.sim, 'SIMULATION banner shown');
  check(s.badge === 'LOCAL_DETERMINISTIC', 'initial badge LOCAL_DETERMINISTIC');
  check(s.status.prep.startsWith('READY') && s.status.diag.startsWith('LOCKED') && s.status.gen.startsWith('LOCKED') && s.status.gate.startsWith('LOCKED'), 'initial states READY/LOCKED/LOCKED/LOCKED');
  check(s.btn.prep === 'enabled' && s.btn.diag === 'disabled' && s.btn.gen === 'disabled' && s.btn.gate === 'disabled', 'only step 1 enabled');
  s = await step('btn-prep');
  check(s.status.prep.startsWith('COMPLETE') && s.status.diag === 'READY' && s.btn.diag === 'enabled', 'after step 1: diag READY + enabled');
  await click('btn-diag'); await sleep(20);
  s = await state();
  check(s.status.diag === 'RUNNING' && s.busy, 'diag shows RUNNING while busy');
  check(['prep', 'diag', 'gen', 'gate'].every((k) => s.btn[k] === 'disabled'), 'all step buttons disabled while RUNNING');
  await idle(); s = await state();
  check(s.status.diag === 'COMPLETE — 12/15 correct, 3 error(s)', `diag COMPLETE 12/15 (${s.status.diag})`);
  check(s.badge === 'ON_DEVICE', 'badge ON_DEVICE after diagnostic');
  check(s.status.gen === 'READY' && s.btn.gen === 'enabled' && s.btn.exportDiag === 'enabled', 'gen READY; diagnostic export available');
  await click('btn-export-diag');
  const d = await lastExport();
  check(d && d.schemaVersion === 'ruleforge.diagnostic.v1' && d.runMode === 'SIMULATION_HARNESS', 'diagnostic export schema + SIMULATION runMode');
  check(d && d.errorTicketIds.length === 3 && d.tickets.length === 15 && d.correctionNeeded === true, 'diagnostic export: 3 errors, 15 tickets');
  s = await step('btn-gen');
  check(s.status.gen === 'COMPLETE — 2 candidate(s)' && s.badge === 'IN_CLOUD', 'gen COMPLETE 2 candidates, badge IN_CLOUD');
  const prompt = s.harness.cloudPrompts[0];
  check(['DIAG-01', 'DIAG-02', 'DIAG-03'].every((id) => prompt.includes(`id=${id} `)) && !prompt.includes('id=DIAG-04 ') && !prompt.includes('VAL-') && !prompt.includes('HOLD'), 'cloud prompt holds only the 3 Nano-error DIAG ids');
  check(s.status.gate === 'READY' && s.btn.gate === 'enabled', 'gate READY');
  s = await step('btn-gate');
  check(s.status.gate === 'COMPLETE — 1/2 candidate(s) passed', `gate COMPLETE 1/2 (${s.status.gate})`);
  check(/rule-v0-cloud-1: PASS/.test(s.body) && /rule-v0-cloud-2: FAIL/.test(s.body), 'per-candidate PASS/FAIL visible');
  check(/Macro-F1 delta \(0\) is below required minimum/.test(s.body), 'rejection reason readable');
  check(/Selected: rule-v0-cloud-1/.test(s.body), 'selected candidate shown');
  check(/2 improved, 0 regressed/.test(s.body), 'candidate 1 per-ticket: 2 improved, 0 regressed');
  await click('btn-export-val');
  const v = await lastExport();
  check(v && v.schemaVersion === 'ruleforge.evidence.v1' && v.runMode === 'SIMULATION_HARNESS' && v.candidates.length === 2, 'validation export: schema, runMode, 2 candidates');
  check(v && v.candidates[0].changeSummary.improved === 2 && v.candidates[0].changeSummary.regressed === 0 && v.selectedCandidateId === 'rule-v0-cloud-1', 'validation export per-ticket summary');
  check(s.harness.unknownTicketCalls === 0 && s.harness.diagCalls === 15 && s.harness.gateCalls === 45, `executor saw only 15 diag + 45 validation calls, 0 other (${s.harness.diagCalls}/${s.harness.gateCalls}/${s.harness.unknownTicketCalls})`);
});

await scenario('S2 zero Nano errors', '?diagErrors=0', async () => {
  await step('btn-prep');
  const s = await step('btn-diag');
  check(s.status.diag === 'COMPLETE — 15/15 correct, 0 error(s)', 'diag 15/15');
  check(s.status.gen.startsWith('NOT NEEDED') && s.btn.gen === 'disabled', 'gen NOT NEEDED + disabled');
  check(/no diagnostic correction is needed/.test(s.body), 'zero-error message');
  await click('btn-export-diag');
  const d = await lastExport();
  check(d && d.correctionNeeded === false && d.errorTicketIds.length === 0, 'zero-error diagnostic export');
  check(s.harness.cloudCalls === 0, 'no cloud call');
});

await scenario('S3 wrong inference source on one diagnostic prediction', '?diagSource=5', async () => {
  await step('btn-prep');
  const s = await step('btn-diag');
  check(s.status.diag.startsWith('FAILED') && /SOURCE_MISMATCH/.test(s.error ?? ''), 'diag FAILED with SOURCE_MISMATCH');
  check(s.status.gen.startsWith('LOCKED') && s.btn.gen === 'disabled' && s.btn.exportDiag === 'absent', 'gen locked, no diagnostic export');
  check(s.badge !== 'ON_DEVICE', 'badge not ON_DEVICE');
});

await scenario('S4 inference fails partway through the diagnostic batch', '?diagFail=7', async () => {
  await step('btn-prep');
  const s = await step('btn-diag');
  check(s.status.diag.startsWith('FAILED') && /ON_DEVICE_FAILED/.test(s.error ?? ''), 'diag FAILED with ON_DEVICE_FAILED');
  check(s.btn.exportDiag === 'absent' && !/Per-ticket diagnostic predictions/.test(s.body), 'no partial results shown or exportable');
});

await scenario('S5 invalid model output', '?diagErrors=0&diagInvalid=2', async () => {
  await step('btn-prep');
  const s = await step('btn-diag');
  check(s.status.diag === 'COMPLETE — 14/15 correct, 1 error(s)', 'invalid output counted as an error');
  check(/DIAG-03 \(expected [A-Z_]+, Nano INVALID_OUTPUT\)/.test(s.body), 'error listed as INVALID_OUTPUT');
});

await scenario('S6 cloud returns invalid JSON', '?cloud=badjson', async () => {
  await step('btn-prep'); await step('btn-diag');
  const s = await step('btn-gen');
  check(s.status.gen.startsWith('FAILED') && /INVALID_RESPONSE/.test(s.error ?? ''), 'gen FAILED INVALID_RESPONSE');
  check(s.status.gate.startsWith('LOCKED') && s.btn.gate === 'disabled' && /No candidates\./.test(s.body), 'no candidates, gate locked');
});

await scenario('S7 cloud network failure', '?cloud=fail', async () => {
  await step('btn-prep'); await step('btn-diag');
  const s = await step('btn-gen');
  check(s.status.gen.startsWith('FAILED') && /NETWORK_UNAVAILABLE/.test(s.error ?? ''), 'gen FAILED NETWORK_UNAVAILABLE');
  check(s.badge !== 'IN_CLOUD', 'badge not IN_CLOUD after failed cloud call');
});

await scenario('S8 retry diagnostics after a full successful run invalidates downstream', '', async () => {
  await step('btn-prep'); await step('btn-diag'); await step('btn-gen');
  let s = await step('btn-gate');
  check(s.status.gate.startsWith('COMPLETE'), 'first full run complete');
  s = await step('btn-diag');
  check(s.status.diag.startsWith('COMPLETE') && s.status.gen === 'READY', 'after re-diagnostic: gen READY again');
  check(s.status.gate.startsWith('LOCKED') && s.btn.exportVal === 'absent' && /No candidates\./.test(s.body), 'old candidates and gate results discarded');
});

await scenario('S9 gate re-run fails: stale results and export removed', '?gateFail=20&gateFailAttempt=2', async () => {
  await step('btn-prep'); await step('btn-diag'); await step('btn-gen');
  let s = await step('btn-gate');
  check(s.status.gate.startsWith('COMPLETE') && s.btn.exportVal === 'enabled', 'gate attempt 1 complete');
  s = await step('btn-gate');
  check(s.status.gate.startsWith('FAILED') && /ON_DEVICE_FAILED/.test(s.error ?? ''), 'gate attempt 2 FAILED');
  check(s.btn.exportVal === 'absent' && !/Selected:/.test(s.body), 'no stale gate results or validation export after failure');
  s = await step('btn-gate');
  check(s.status.gate.startsWith('COMPLETE'), 'recovery: gate attempt 3 complete');
});

await scenario('S10 repeated cloud generation that fails discards old candidates and gate', '?cloudFailAttempt=2&cloud=fail', async () => {
  // attempt 1 succeeds (failure only on attempt 2)
  await step('btn-prep'); await step('btn-diag');
  let s = await step('btn-gen');
  check(s.status.gen.startsWith('COMPLETE'), 'gen attempt 1 complete');
  s = await step('btn-gate');
  check(s.status.gate.startsWith('COMPLETE'), 'gate complete');
  s = await step('btn-gen');
  check(s.status.gen.startsWith('FAILED') && /No candidates\./.test(s.body), 'gen attempt 2 FAILED, candidates discarded');
  check(s.status.gate.startsWith('LOCKED') && s.btn.exportVal === 'absent', 'gate results discarded and locked');
});

await scenario('S11 on-device model unavailable', '?prep=unavailable', async () => {
  const s = await step('btn-prep');
  check(s.status.prep.startsWith('UNAVAILABLE') && s.badge === 'UNAVAILABLE', 'prep UNAVAILABLE, badge UNAVAILABLE');
  check(/Cloud is NOT used as a substitute/.test(s.body), 'explicit no-fallback message');
  check(s.btn.diag === 'disabled' && s.status.diag.startsWith('LOCKED'), 'diagnostic stays locked');
  check(s.harness.cloudCalls === 0 && s.harness.deviceCalls === 0, 'no model calls');
});

await scenario('S12 on-device initialisation fails', '?prep=fail', async () => {
  const s = await step('btn-prep');
  check(s.status.prep.startsWith('UNAVAILABLE') && /ON_DEVICE_UNAVAILABLE/.test(s.error ?? ''), 'init failure reported as UNAVAILABLE');
});

await scenario('S13 candidate regresses', '?gate=regress&cloud=one', async () => {
  await step('btn-prep'); await step('btn-diag'); await step('btn-gen');
  const s = await step('btn-gate');
  check(s.status.gate === 'COMPLETE — 0/1 candidate(s) passed', 'regressing candidate fails');
  check(/0 improved, 2 regressed/.test(s.body) && /Selected: none/.test(s.body), 'regressions shown, nothing selected');
});

const noStaleEvidence = (s) =>
  s.btn.exportDiag === 'absent' && s.btn.exportVal === 'absent' && /No diagnostic results\./.test(s.body) &&
  /No candidates\./.test(s.body) && /No gate results\./.test(s.body);

await scenario('S14 successful re-preparation after a full workflow requires a fresh diagnostic', '', async () => {
  await step('btn-prep'); await step('btn-diag'); await step('btn-gen');
  let s = await step('btn-gate');
  check(s.status.gate.startsWith('COMPLETE') && s.btn.exportVal === 'enabled', 'first full workflow complete');
  s = await step('btn-prep');
  check(s.status.prep.startsWith('COMPLETE'), 're-preparation complete');
  check(s.badge === 'LOCAL_DETERMINISTIC' && !/Gate predictions produced/.test(s.body), 'badge no longer describes discarded AI results');
  check(noStaleEvidence(s), 'previous diagnostic, candidates, gate results and both exports discarded');
  check(s.status.diag === 'READY' && s.btn.diag === 'enabled', 'diagnostic READY again (fresh run required)');
  check(s.status.gen.startsWith('LOCKED') && s.btn.gen === 'disabled', 'cloud generation locked until a fresh diagnostic');
  check(s.status.gate.startsWith('LOCKED') && s.btn.gate === 'disabled', 'gate locked');
  const callsBefore = s.harness.cloudCalls;
  s = await step('btn-diag');
  check(s.status.diag.startsWith('COMPLETE') && s.status.gen === 'READY', 'fresh diagnostic unlocks cloud generation');
  check(s.harness.cloudCalls === callsBefore, 'no cloud call happened during re-preparation');
});

await scenario('S15 failed re-preparation after a full workflow leaves no exportable evidence', '?prep=fail&prepFailAttempt=2', async () => {
  await step('btn-prep'); await step('btn-diag'); await step('btn-gen');
  let s = await step('btn-gate');
  check(s.status.gate.startsWith('COMPLETE') && s.btn.exportDiag === 'enabled' && s.btn.exportVal === 'enabled', 'first full workflow complete with both exports');
  s = await step('btn-prep');
  check(s.status.prep.startsWith('UNAVAILABLE') && /ON_DEVICE_UNAVAILABLE/.test(s.error ?? ''), 're-preparation failed and is reported');
  check(noStaleEvidence(s), 'no old diagnostic, candidates, gate results or exports remain');
  check(['diag', 'gen', 'gate'].every((k) => s.btn[k] === 'disabled'), 'steps 2-4 disabled');
  check(s.status.diag.startsWith('LOCKED') && s.status.gen.startsWith('LOCKED') && s.status.gate.startsWith('LOCKED'), 'steps 2-4 LOCKED');
});

// Real application page: load only (no clicks) — must make no external request.
current = 'R1 real page load (index.html), no clicks';
await open(`${ORIGIN}/`);
await sleep(1500);
{
  const s = await state();
  check(!s.sim && s.badge === 'LOCAL_DETERMINISTIC', 'real page: no SIMULATION banner, badge LOCAL_DETERMINISTIC');
  check(s.status.prep.startsWith('READY') && s.status.diag.startsWith('LOCKED') && s.btn.gen === 'disabled', 'real page initial states');
  check(/Stage 1 Lexical Diagnostic Baseline — LOCAL_DETERMINISTIC, display only/.test(s.body), 'Stage 1 lexical section preserved and labelled');
  check(external().length === 0, `real page load made no external request (${external().length})`);
}

ws.close();
chrome.kill();
await sleep(500);
await rm(profile, { recursive: true, force: true }).catch(() => {});

let failed = 0;
for (const r of results) {
  if (!r.pass) failed++;
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  [${r.scenario}] ${r.label}`);
}
console.log(`\n${results.length - failed}/${results.length} browser checks passed`);
process.exit(failed ? 1 : 0);
