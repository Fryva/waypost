import './env.mjs';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { getSystemErrorMap } from 'node:util';
import { createNativeEndpoint, createNativeModelInventoryEndpoint, nativeInventoryFailureClosure } from '../scripts/team-transport.mjs';
import { observeCodexProtocolAccountQuota } from '../scripts/team-quota-native.mjs';
import { cliInvoker } from '../scripts/team-mcp.mjs';
import { verifyCodingSandbox } from '../scripts/handoff-benchmark.mjs';
import { runHandoffCommand } from '../bin/cli/handoff-process.mjs';
import { captureCommand } from '../bin/cli/handoff-capture.mjs';

// spawn() with no file descriptors left, without using any up: only the system call under Node's spawn is replaced,
// so the child is the one Node itself returns, without pid and stdio, its 'error' event still to come. Never exhaust
// real descriptors here: that fills the file table of the whole machine. A signal sent before the 'error' event goes
// to a pid nobody set, normally 0, this very process group: it is recorded, not sent.
const errno = name => [...getSystemErrorMap()].find(([, [code]]) => code === name)[0];
const handle = Object.getPrototypeOf(new ChildProcess()._handle);
async function withoutDescriptors(code, start) {
  const { spawn: realSpawn, kill } = handle, signals = [];
  handle.spawn = () => errno(code);
  handle.kill = function (signal) { if (this.pid) return kill.call(this, signal); signals.push(signal); return errno('ESRCH'); };
  try {
    const outcome = await Promise.resolve().then(start).then(value => ({ value }), error => ({ error }));
    await new Promise(setImmediate); // an 'error' event nobody listens to ends the test here
    assert.deepEqual(signals, []);
    return outcome;
  } finally { handle.spawn = realSpawn; handle.kill = kill; }
}

const root = realpathSync(mkdtempSync(join(tmpdir(), 'waypost-no-descriptors-')));
after(() => rmSync(root, { recursive: true, force: true }));
const executable = process.execPath, NOTHING_STARTED = { stopped: true, owned_processes: 0, process_group_closed: true };
const descriptor = harness => ({ managed: true, harness, cwd: root, executable, timeout_ms: 1500, ...(harness === 'opencode' ? { spawn_server: true } : {}) });
const registration = () => { const counts = { registered: 0, released: 0 }; return { counts, heavyJobs: () => [], registerPeer: async () => { counts.registered++; return { setJob() {}, release() { counts.released++; } }; } }; };

for (const code of ['EMFILE', 'ENFILE']) {
  for (const [harness, failure] of [['claude', 'native-process-failed'], ['codex', 'native-process-failed'], ['opencode', 'native-server-start-failed']]) {
    test(`${code}: a ${harness} peer fails with ${failure} and proves nothing was started`, async () => {
      const { counts, ...dependencies } = registration();
      const { error } = await withoutDescriptors(code, () => createNativeEndpoint(descriptor(harness), dependencies));
      assert.equal(error?.code, failure, error?.stack);
      assert.deepEqual(nativeInventoryFailureClosure(error), NOTHING_STARTED);
      assert.deepEqual(counts, { registered: 1, released: 1 });
    });
    test(`${code}: a ${harness} model inventory fails with ${failure} and proves nothing was started`, async () => {
      const { error } = await withoutDescriptors(code, () => createNativeModelInventoryEndpoint(descriptor(harness), { heavyJobs: () => [] }));
      assert.equal(error?.code, failure, error?.stack);
      assert.deepEqual(nativeInventoryFailureClosure(error), NOTHING_STARTED);
    });
  }
  test(`${code}: a Codex that cannot restart carries the stop of its first process, which did run`, async () => {
    let spawned = 0;
    const first = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), kill() { queueMicrotask(() => this.emit('close', 0)); return true; } });
    first.stdin = { write(line) { const { id, method } = JSON.parse(line), result = { initialize: {}, 'config/read': { config: { mcp_servers: { fixture: {} } } } }[method]; if (result) queueMicrotask(() => first.stdout.write(JSON.stringify({ id, result }) + '\n')); } };
    const { counts, ...dependencies } = registration();
    const { error } = await withoutDescriptors(code, () => createNativeEndpoint(descriptor('codex'), { ...dependencies, spawnProcess: (...args) => spawned++ ? spawn(...args) : first }));
    assert.equal(error?.code, 'native-process-failed', error?.stack);
    assert.equal(spawned, 2);
    assert.deepEqual(nativeInventoryFailureClosure(error), { ...NOTHING_STARTED, owned_processes: 1 });
    assert.deepEqual(counts, { registered: 2, released: 2 });
  });
  test(`${code}: the Codex account quota read fails with its process error`, async () => {
    const billing = { provider: 'openai', origin: 'https://chatgpt.com', auth_method: 'chatgpt', account: 'a'.repeat(64), sku: 'plus', mode: 'subscription' };
    const { error } = await withoutDescriptors(code, () => observeCodexProtocolAccountQuota({ descriptor: descriptor('codex'), binding: { billing }, spawnProcess: (...args) => spawn(...args) }));
    assert.equal(error?.message, 'quota-native-process-error', error?.stack);
  });
  test(`${code}: a team MCP call fails with team-command-failed`, async () => {
    const { error } = await withoutDescriptors(code, () => cliInvoker({ project: root, team: 'team', credential: join(root, 'credential') })('waypost_inbox', {}));
    assert.equal(error?.message, 'team-command-failed', error?.stack);
  });
  test(`${code}: a handoff team command names the failure and is closed`, async () => {
    const { error } = await withoutDescriptors(code, () => runHandoffCommand(executable, [], { deadlineAt: Date.now() + 5000 }));
    assert.equal(error?.message, `handoff-team-command-failed:${code}`, error?.stack);
    assert.equal(error.command_cleanup.process_closed, true);
  });
  test(`${code}: a handoff capture publishes the spawn error`, async () => {
    const input = join(root, 'input.json'); writeFileSync(input, JSON.stringify({ goal: 'goal', next_step: 'next' }));
    const { value, error } = await withoutDescriptors(code, () => captureCommand({ root, input, outputDir: `capture-${code}`, argv: [executable], timeoutMs: 3000, maxLogBytes: 65536 }));
    assert.ifError(error);
    assert.equal(value.status, 1);
    assert.deepEqual(value.receipt.command, { exit_code: null, signal: null, spawn_error: code });
    assert.deepEqual(value.receipt.capture, { complete: false, reason: 'capture-spawn-error' });
  });
  test(`${code}: the coding benchmark refuses its sandbox`, { skip: process.platform !== 'darwin' }, async () => {
    const policyPath = join(root, 'policy'); writeFileSync(policyPath, '(version 1)');
    const { error } = await withoutDescriptors(code, () => verifyCodingSandbox({ root }, { policyPath }));
    assert.match(error?.message, /sandbox-control-failed/, error?.stack);
  });
}
test('the failed child of these tests is the one Node returns: no pid, no stdio, its error on a later tick', async () => {
  await withoutDescriptors('EMFILE', async () => {
    const child = spawn(executable, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    assert.deepEqual([child.pid, child.stdin, child.stdout, child.stderr], [undefined, undefined, undefined, undefined]);
    const closed = once(child, 'close').catch(error => error);
    assert.equal((await closed).code, 'EMFILE');
  });
});
