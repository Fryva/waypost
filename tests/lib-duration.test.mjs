// waypost — tests for scripts/lib-duration.mjs, the one reader of a span of
// time, and for every `run --heavy` / `capacity` option that takes one.
// WAYPOST_HEAVY_WAIT is in test-runner.test.mjs, `--older-than` in presence.test.mjs.
//   node --test tests/lib-duration.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { badDuration, parseDuration } from "../scripts/lib-duration.mjs";
import { ambientEnv } from "./env.mjs";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const GB = 1024 ** 3;
const S = 1000, M = 60 * S, H = 60 * M, D = 24 * H;

test("parseDuration: the spellings people and agents write", () => {
  for (const [spec, ms] of [
    ["30s", 30 * S], ["120m", 2 * H], ["2h", 2 * H], ["2d", 2 * D],
    ["1.5h", 90 * M], ["0.5s", 500], ["2H", 2 * H], ["90M", 90 * M], ["2 h", 2 * H], [" 2h ", 2 * H],
    ["1h30m", 90 * M], ["1h 30m", 90 * M], ["1d2h3m4s", D + 2 * H + 3 * M + 4 * S],
    ["45sec", 45 * S], ["2secs", 2 * S], ["1second", S], ["90seconds", 90 * S],
    ["90min", 90 * M], ["90mins", 90 * M], ["1minute", M], ["90 minutes", 90 * M],
    ["2hr", 2 * H], ["2hrs", 2 * H], ["1hour", H], ["2 hours", 2 * H], ["1 hour 30 minutes", 90 * M],
    ["1day", D], ["2days", 2 * D], ["0s", 0], ["0.0001s", 0],
  ]) assert.equal(parseDuration(spec), ms, JSON.stringify(spec));
});

test("parseDuration: what is not a span is null, never a guess", () => {
  for (const spec of [
    "", " ", "2", "0", "7200", "1.5", "h", "off", "soon", "--json", "-2h", "+2h", "1e3s", "Infinity", "NaN",
    "500ms", "5mo", "2w", "6x", "2hh", "1h30", "30 1h", ".5h", "2.h", "1,5h", "1.5.5h", "PT2H", "2:00", "2ч", "2h;", "2h\nx",
    "9".repeat(400) + "h", undefined, null,
  ]) assert.equal(parseDuration(spec), null, JSON.stringify(spec));
});

test("badDuration: says what is wrong, with spellings that work", () => {
  assert.equal(badDuration("120"), '"120" has no unit (120s, 120m or 120h)');
  assert.equal(badDuration("3s", "at least 6s"), '"3s" is too short (at least 6s)');
  assert.equal(badDuration("0s"), '"0s" is too short (more than zero)');
  for (const spec of ["soon", "", undefined, "2w"]) {
    const [, shown] = badDuration(spec).split("write it like ");
    for (const ok of shown.split(/, | or /)) assert.ok(parseDuration(ok) > 0, ok);
  }
});

// ─── every option reads a span the same way ─────────────────────────────

function cli(args, extra = {}) {
  const home = mkdtempSync(join(tmpdir(), "waypost-duration-"));
  try {
    return spawnSync(process.execPath, [join(REPO, "bin", "waypost"), ...args], {
      encoding: "utf8", cwd: home, timeout: 15000,
      env: {
        ...ambientEnv(),
        HOME: home, USERPROFILE: home, XDG_STATE_HOME: home, LOCALAPPDATA: home,
        WAYPOST_NO_BEAT: "1", WAYPOST_DISK_CHECK: "off",
        WAYPOST_CAPACITY_PROBE: JSON.stringify({ cores: 8, busy: 0, available: 8 * GB, total: 16 * GB }),
        ...extra,
      },
    });
  } finally { rmSync(home, { recursive: true, force: true }); }
}
const job = ["--", process.execPath, "-e", "process.exit(7)"];

test("run --heavy: hours, fractions, compounds and words are accepted by --wait and --max-time, short ones by --stall", () => {
  for (const opt of [["--wait", "2h"], ["--wait=2h"], ["--wait", "1h30m"], ["--wait", "90 min"], ["--wait", "0s"],
    ["--max-time", "1.5h"], ["--max-time", "1h30m"], ["--stall", "0.05h"], ["--stall", "2 minutes"]]) {
    const r = cli(["run", "--heavy", ...opt, ...job]);
    assert.equal(r.status, 7, `${opt.join(" ")}\n${r.stderr}`);
  }
});

test("run --heavy: a refused span starts nothing and prints a whole command that works", () => {
  for (const [name, spec, status, why] of [
    ["--wait", "120", 1, /"120" has no unit \(120s, 120m or 120h\)/], ["--wait", "soon", 1, /not a span of time/],
    ["--max-time", "5", 2, /no unit/], ["--max-time", "0s", 2, /too short \(at least 1s\)/],
    ["--stall", "2", 2, /no unit/], ["--stall", "3s", 2, /too short \(at least 6s\)/],
  ]) {
    const r = cli(["run", "--heavy", name, spec, ...job]);
    assert.equal(r.status, status, `${name} ${spec}\n${r.stderr}`);
    assert.match(r.stderr, why);
    assert.match(r.stderr, /nothing was started/);
    const [, shown] = r.stderr.match(/^  for example: waypost run --heavy (\S+ \S+) -- .*process\.exit/m) || [];
    assert.equal(shown?.split(" ")[0], name, r.stderr);
    assert.equal(cli(["run", "--heavy", ...shown.split(" "), ...job]).status, 7, shown);
  }
});

test("--stall in hours still weakens the watchdog, so it stays the owner's", () => {
  const harness = { WAYPOST_HARNESS: "claude", CLAUDECODE: "1" };
  for (const args of [["run", "--heavy", "--stall", "1h", ...job], ["run", "--heavy", "--stall", "0.1h", ...job], ["run", "--heavy", "--stall", "5m1s", ...job],
    ["run", "--heavy", "--stall", "1d", ...job], ["capacity", "--stall", "2h"], ["capacity", "--stall=2h"], ["capacity", "--stall", "5m1s"]]) {
    // Without a harness too: a test has no terminal, and nobody can answer.
    for (const env of [harness, {}]) {
      const r = cli(args, env);
      assert.equal(r.status, 2, `${args.join(" ")}\n${r.stdout}${r.stderr}`);
      assert.match(r.stderr, /only the owner, in their own terminal, may weaken the stall watchdog/);
    }
  }
});

test("capacity --stall: a shorter span is set, a refused one sets nothing and names the command", () => {
  const set = cli(["capacity", "--stall", "0.05h", "--json"]);
  assert.equal(set.status, 0, set.stderr);
  assert.equal(JSON.parse(set.stdout).stall.stall_ms, 3 * M);
  for (const [spec, why] of [["10", /no unit/], ["3s", /too short \(at least 30s\)/], ["--json", /not a span of time/]]) {
    const r = cli(["capacity", "--stall", spec]);
    assert.equal(r.status, 1, spec);
    assert.match(r.stderr, why);
    assert.match(r.stderr, /nothing was set\n  for example: waypost capacity --stall 5m$/m);
  }
});
