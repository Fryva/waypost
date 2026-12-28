import { ambientEnv } from "./env.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openRepository } from "../scripts/audit/git.mjs";
import { decodeKey, readSigners } from "../scripts/audit/keys.mjs";
import { signatureCheck } from "../scripts/audit/signatures.mjs";
import { randomFrom } from "./helpers/random.mjs";
import { adr, command, files, owner, scopeRepo } from "./helpers/scope-repo.mjs";
import { TYPES, armour, certify, escapeVector, makeKey, readVectors, string, withHeader } from "./helpers/ssh-signature.mjs";

const FILE = fileURLToPath(new URL("../scripts/audit/recipes/vectors.txt", import.meta.url));
const vectors = readVectors(readFileSync(FILE, "latin1"));
const lists = vectors.filter(({ kind }) => kind === "list"), commits = vectors.filter(({ kind }) => kind === "commit");
const signers = lists.find(({ name }) => name === "signers").bytes;

function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), "waypost-signers-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
// Neither the developer's configuration nor their keys take part.
const isolated = (home) => ({ ...ambientEnv(), HOME: home, LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" });

const noKeygen = spawnSync("ssh-keygen", ["-l", "-f", FILE]).error ? "no ssh-keygen here" : false;

// Which of these [type, base64] the owner's recipe takes: `ssh-keygen -l` reads
// it, and the base64 starts as every key of the type does.
function taken(dir, keys) {
  const file = join(dir, "keys");
  writeFileSync(file, keys.map(([type, base64], i) => `${type} ${base64} key-${i}\n`).join(""));
  const { stdout } = spawnSync("ssh-keygen", ["-l", "-f", file], { encoding: "latin1", env: isolated(dir), maxBuffer: 1 << 26 });
  const read = new Set([...stdout.matchAll(/ key-(\d+) \(/g)].map(([, i]) => Number(i)));
  return keys.map(([type, base64], i) => read.has(i) && base64.startsWith(startOf(type)));
}
function startOf(type) {
  const curve = /nistp\d+/.exec(type), names = Buffer.concat([string(type), ...(curve ? [string(curve[0])] : [])]);
  return names.toString("base64").slice(0, Math.floor((names.length * 8) / 6));
}
const readable = (type, base64) => {
  try { return readSigners(Buffer.from(`owner ${type} ${base64}\n`)).size === 1; } catch { return false; }
};

test("the closure reads each list of signers as the vectors say", () => {
  assert.ok(lists.length > 50);
  for (const { name, answers: [answer], bytes } of lists) {
    if (answer === "unreadable") assert.throws(() => readSigners(bytes), /list of signers/, name);
    else assert.equal(readSigners(bytes).size, Number(answer), name);
  }
  assert.deepEqual([...readSigners(signers)].map((key) => key.split(" ")[0]).sort(), [...TYPES].sort());
});

test("a key is the same key in every spelling that is read", () => {
  const spelled = (name) => [...readSigners(lists.find((list) => list.name === name).bytes)][0];
  const listed = readSigners(signers);
  for (const name of ["rsa-needless-zero", "sk-application-last-nul", "comment-led-by-space"]) assert.ok(listed.has(spelled(name)), name);
  assert.ok(!listed.has(spelled("sk-other-application")) && !listed.has(spelled("rsa-1024")));
  const key = makeKey("ssh-ed25519");
  assert.equal(decodeKey(certify(key).blob), null);
  assert.equal(decodeKey(Buffer.alloc(0)), null);
  assert.equal(decodeKey(Buffer.concat([string("constructor"), key.fields])), null);
});

test("the closure reads the keys the recipe takes, and no other", { skip: noKeygen }, (t) => {
  const dir = folder(t), next = randomFrom(99), keys = [];
  for (const { bytes } of lists) for (const [, type, base64] of bytes.toString("latin1").matchAll(/^owner (\S+) ([A-Za-z0-9+/]+={0,3})$/gm)) {
    if (TYPES.includes(type)) keys.push([type, base64]);
  }
  assert.ok(taken(dir, keys).filter(Boolean).length > 7);
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
  for (const type of TYPES) {
    const { blob } = makeKey(type), base64 = blob.toString("base64"), put = (bytes) => keys.push([type, bytes.toString("base64")]);
    for (let i = 0; i < 300; i++) {
      const at = next(blob.length), flipped = Buffer.from(blob);
      flipped[at] ^= 1 << next(8);
      put(flipped);
      put(Buffer.concat([blob.subarray(0, at), Buffer.alloc(1), blob.subarray(at)]));
      put(Buffer.concat([blob.subarray(0, at), blob.subarray(at + 1)]));
      const c = next(base64.length);
      keys.push([type, `${base64.slice(0, c)}${ALPHABET[next(65)]}${base64.slice(c + 1)}`]);
    }
  }
  const takes = taken(dir, keys);
  for (const [i, [type, base64]] of keys.entries()) assert.equal(readable(type, base64), takes[i], `${type} ${base64}`);
  assert.ok(takes.filter(Boolean).length > 500 && takes.filter((take) => !take).length > 500);
});

test("the vectors come out of a shell's printf as they went in", { skip: process.platform === "win32" }, (t) => {
  const script = `while IFS= read -r line; do case $line in
    "#"*) ;;
    "commit "*) read -r kind name format recipe closure bytes <<E
$line
E
      printf '%b' "$bytes" > "$1/$name" ;;
    *) read -r kind name answer bytes <<E
$line
E
      printf '%b' "$bytes" > "$1/$name" ;;
  esac; done < "$2"`;
  assert.equal(new Set(vectors.map(({ name }) => name)).size, vectors.length);
  for (const shell of ["sh", "dash", "bash"]) {
    const dir = join(folder(t), shell);
    mkdirSync(dir);
    const run = spawnSync(shell, ["-c", script, shell, dir, FILE], { encoding: "utf8", env: isolated(dir) });
    if (run.error?.code === "ENOENT" && shell !== "sh") continue;
    assert.equal(run.stderr, "", shell);
    for (const { name, bytes } of vectors) assert.deepEqual(readFileSync(join(dir, name)), bytes, `${shell}: ${name}`);
  }
  for (const text of [" a ", "\\0101", "\\", "\0\xff\n", ""]) {
    assert.deepEqual(readVectors(`list x 0 ${escapeVector(Buffer.from(text, "latin1"))}`)[0].bytes, Buffer.from(text, "latin1"));
  }
});

// Commits not in git's own form that `git verify-commit` alone calls good.
const ACCEPTED = ["armour-crlf", "nul-in-armour", "header-twice", "header-of-both", "header-of-both-ours-last", "header-before-parent",
  "header-before-committer", "sha256-header-twice"];

test("git judges each signed commit as the vectors say, but for the form", { skip: noKeygen }, (t) => {
  const dir = folder(t), keys = join(dir, "signers"), absent = join(dir, "absent");
  writeFileSync(keys, signers);
  const git = (format, args, input) => spawnSync("git", args, { cwd: join(dir, format), input, env: isolated(dir) });
  for (const format of ["sha1", "sha256"]) {
    mkdirSync(join(dir, format));
    assert.equal(git(format, ["init", "-q", "--bare", `--object-format=${format}`]).status, 0);
  }
  for (const { name, answers: [format, recipe, closure], bytes } of commits) {
    const put = git(format, ["hash-object", "--literally", "-t", "commit", "-w", "--stdin"], bytes);
    assert.equal(put.status, 0, `${name}: ${put.stderr}`);
    const { status, stderr } = git(format, ["-c", "gpg.format=ssh", "-c", `gpg.openpgp.program=${absent}`, "-c", `gpg.x509.program=${absent}`,
      "-c", `gpg.ssh.allowedSignersFile=${keys}`, "-c", "gpg.ssh.program=ssh-keygen", "-c", "gpg.minTrustLevel=undefined",
      "-c", `gpg.ssh.revocationFile=${absent}`, "verify-commit", String(put.stdout).trim()]);
    const isFar = name.startsWith("date-2-63") && closure === "stop";
    assert.equal(status, isFar ? 128 : closure === "good" || ACCEPTED.includes(name) ? 0 : 1, `${name}: ${stderr}`);
    if (recipe !== "-") assert.equal(recipe, closure === "stop" ? "none" : closure, name);
  }
});

test("the vectors' signatures are whole, under a certificate too", { skip: noKeygen }, (t) => {
  const dir = folder(t), file = join(dir, "sig");
  for (const { name, bytes } of commits.filter(({ name }) => /^(good|certificate)-/.test(name))) {
    const [header, value] = /^gpgsig ((?:.*\n )*.*)\n/m.exec(bytes.toString("latin1"));
    writeFileSync(file, value.replaceAll("\n ", "\n"));
    const signed = Buffer.from(bytes.toString("latin1").replace(header, ""), "latin1");
    const check = (input) => spawnSync("ssh-keygen", ["-q", "-Y", "check-novalidate", "-n", "git", "-O", "print-pubkey", "-s", file], { input, env: isolated(dir) });
    const { status, stdout, stderr } = check(signed), [type] = String(stdout).split(" "), [, kind, short] = /^([a-z]+)-(.*)$/.exec(name);
    assert.equal(status, 0, `${name}: ${stderr}`);
    assert.equal(type.replace("@openssh.com", ""), kind === "good" ? short : `${short}-cert-v01`, name);
    assert.equal(check(Buffer.concat([signed, Buffer.from("x")])).status, 255, name);
  }
});

// ─── the closure's own check ───────────────────────────────────────────

// Sets environment variables of this process until the test ends.
function withEnv(t, vars) {
  const old = { ...process.env };
  Object.assign(process.env, vars);
  t.after(() => {
    for (const name of Object.keys(process.env)) if (!(name in old)) delete process.env[name];
    Object.assign(process.env, old);
  });
}
const judged = (check, id) => { try { return check(id) ? "good" : "none"; } catch (e) { return e.message.startsWith(`the signature of ${id} gives no answer: `) ? "stop" : e.message; } };
const listOf = (name) => lists.find((list) => list.name === name).bytes;

test("the closure judges each signed commit as the vectors say", { skip: noKeygen }, (t) => {
  const temporary = folder(t), repos = { sha1: scopeRepo(t), sha256: scopeRepo(t, "sha256") };
  withEnv(t, { ...isolated(temporary), TMPDIR: temporary, TEMP: temporary, TMP: temporary });
  for (const { name, answers: [format, , closure], bytes } of commits) {
    const { dir, write } = repos[format];
    assert.equal(judged(signatureCheck(openRepository(dir), signers), write("commit", bytes)), closure, name);
  }
  assert.deepEqual(readdirSync(temporary), []);
});

test("no setting of the user's changes the answer", { skip: noKeygen }, (t) => {
  const { dir, git, write } = scopeRepo(t), other = folder(t), check = signatureCheck(openRepository(dir), signers);
  const revoked = join(other, "revoked"), absent = join(other, "absent");
  writeFileSync(revoked, signers.toString("latin1").replaceAll("owner ", ""));
  for (const [name, value] of Object.entries({
    "gpg.format": "openpgp", "gpg.program": absent, "gpg.ssh.program": absent, "gpg.ssh.allowedSignersFile": absent,
    "gpg.ssh.revocationFile": revoked, "gpg.minTrustLevel": "ultimate", "log.showSignature": "true", "alias.verify-commit": "version",
  })) git("config", name, value);
  for (const { name, answers: [format], bytes } of commits.filter(({ name }) => /^(good-|unsigned)/.test(name))) {
    if (format === "sha1") assert.equal(judged(check, write("commit", bytes)), name === "unsigned" ? "none" : "good", name);
  }
});

// A PATH that holds git and, when given, this script as ssh-keygen.
function pathWith(t, script = null) {
  const dir = folder(t), { stdout } = spawnSync("git", ["--exec-path"], { encoding: "utf8" });
  symlinkSync(join(stdout.trim(), "git"), join(dir, "git"));
  if (script !== null) writeFileSync(join(dir, "ssh-keygen"), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  return dir;
}
const BROKEN = [null, "exit 1", "exit 0", "exit 255", "kill -9 $$"];

test("without a working ssh-keygen a listed key gives no answer", { skip: process.platform === "win32" }, (t) => {
  const { dir, write } = scopeRepo(t), git = openRepository(dir);
  const ids = new Map(commits.filter(({ answers: [format] }) => format === "sha1").map(({ name, bytes }) => [name, write("commit", bytes)]));
  const paths = BROKEN.map((script) => pathWith(t, script)), check = signatureCheck(git, signers);
  withEnv(t, {});
  for (const [i, script] of BROKEN.entries()) {
    process.env.PATH = paths[i];
    const listed = script === null ? [...ids.keys()].filter((name) => /^(good|changed)-/.test(name)) : ["good-ssh-ed25519"];
    for (const name of listed) assert.equal(judged(check, ids.get(name)), "stop", `${script}: ${name}`);
    for (const name of ["unsigned", "key-not-listed", "certificate-ssh-ed25519"]) assert.equal(judged(check, ids.get(name)), "none", `${script}: ${name}`);
    // The list spells the key otherwise than the signature does.
    for (const [list, name] of [["rsa-needless-zero", "good-ssh-rsa"], ["sk-application-last-nul", "good-sk-ssh-ed25519"]]) {
      assert.equal(judged(signatureCheck(git, listOf(list)), ids.get(name)), "stop", `${script}: ${list}`);
    }
  }
});

const ZONE = "docs/adr/auth.md", REPOSITORY = "12345";
const START = { [ZONE]: adr(["src/auth"], ["WP-1"]), "src/auth/a": "1", "src/b": "1" };

// A repository with a zone, and `signed` to add a commit under a key.
function zoned(t, format) {
  const repo = scopeRepo(t, format), git = openRepository(repo.dir), read = (id) => git(["cat-file", "commit", id]);
  const change = (parents, changed, message = "a change\n") => repo.commit(parents, files({ ...START, ...changed }), message);
  const signed = (key, parents, changed, message, edit = (bytes) => bytes) => {
    const bytes = edit(read(change(parents, changed, message)));
    return repo.write("commit", withHeader(bytes, armour(key, bytes), { name: format === "sha256" ? "gpgsig-sha256" : "gpgsig" }));
  };
  const base = change([], {});
  const audit = (head, { from = base, keys, repository = REPOSITORY, env } = {}) =>
    command(repo.dir, ["scope", "audit", "--range", `${from}..${head}`, ...(keys ? ["--keys", keys, "--repository", repository] : [])], env);
  return { ...repo, read, change, signed, base, audit };
}

async function expect(cases) {
  const results = await Promise.all(cases.map(([, run]) => run));
  for (const [i, [name, , status, words]] of cases.entries()) {
    const { stdout, stderr } = results[i], said = `${name}: ${results[i].status}\n${stdout}${stderr}`;
    assert.equal(results[i].status, status, said);
    if (typeof words === "string") assert.equal(stdout, words, name);
    else if (words) assert.match(stdout + stderr, words, said);
  }
}

test("scope audit --keys counts what the owner signed for this repository", { skip: noKeygen }, async (t) => {
  const { dir, git, change, signed, base, audit } = zoned(t), key = makeKey("ssh-ed25519"), stranger = makeKey("ssh-ed25519");
  const own = join(folder(t), "own");
  assert.equal(spawnSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-C", "own", "-f", own]).status, 0);
  writeFileSync(join(dir, "keys"), `# the owner\n${key.line} laptop\nowner ${readFileSync(`${own}.pub`, "utf8").trim()}\n`);
  const keys = "keys", edit = { "src/auth/a": "2" }, wide = { [ZONE]: adr(["src/auth"], ["WP-1", "WP-2"]) };
  const approval = owner("Approval", base), elsewhere = owner("Approval", base, "54321"), fence = owner("Fence", base);
  const approved = signed(key, [base], edit, approval), abroad = signed(key, [base], edit, elsewhere);
  const decided = signed(key, [base], wide, fence), tighter = { [ZONE]: adr(["src/auth", "src/more"], ["WP-1"]) };
  // Git and ssh-keygen make this key and this signature themselves.
  const byGit = git("-c", "gpg.format=ssh", "-c", "gpg.ssh.program=ssh-keygen", "-c", `user.signingKey=${own}`,
    "-c", "user.name=Owner", "-c", "user.email=owner@example.com", "commit-tree", "-S", "-p", base, "-m", approval, `${approved}^{tree}`);
  const passed = (head) => `passed ${base.slice(0, 12)}..${head.slice(0, 12)}\n`, zone = /changed without a story the zone allows/;
  await expect([
    ["approval", audit(approved, { keys }), 0, passed(approved)],
    ["approval signed by git", audit(byGit, { keys }), 0, passed(byGit)],
    ["approval in CI", audit(approved, { keys, env: { CI: "true" } }), 0, passed(approved)],
    ["approval, unsigned", audit(change([base], edit, approval), { keys }), 4, zone],
    ["approval of another key", audit(signed(stranger, [base], edit, approval), { keys }), 4, zone],
    ["approval for another repository", audit(abroad, { keys }), 4, zone],
    ["the same by its form alone", audit(abroad), 0, /Signatures were not checked/],
    ["approval audited as another repository", audit(approved, { keys, repository: "1" }), 4, zone],
    ["a signature without trailers", audit(signed(key, [base], edit, "a change\n"), { keys }), 4, zone],
    ["fence", audit(decided, { keys }), 0, passed(decided)],
    ["fence, unsigned", audit(change([base], wide, fence), { keys }), 4, /only a fence commit signed by the owner may do/],
    ["fence of another key", audit(signed(stranger, [base], wide, fence), { keys }), 4, /only a fence commit signed/],
    ["a decision changed after it", audit(change([decided], tighter), { keys }), 4, new RegExp(`not as the owner signed it in ${decided.slice(0, 12)}`)],
    ["the same with no decision", audit(change([base], tighter), { keys }), 0],
  ]);
});

test("a signature without an answer ends the audit, neither passed nor refused", { skip: noKeygen }, async (t) => {
  const { dir, write, read, change, signed, base, audit } = zoned(t), key = makeKey("ssh-ed25519"), stranger = makeKey("ssh-ed25519"), keys = "keys";
  writeFileSync(join(dir, "keys"), `${key.line}\n`);
  const stop = (id) => new RegExp(`^waypost scope: the signature of ${id} gives no answer: `);
  const edited = (bytes, from, to) => Buffer.from(bytes.toString("latin1").replace(from, to), "latin1");
  const far = (bytes) => edited(bytes, /^(committer .*>) \d+/m, "$1 9223372036854775808");
  const late = signed(stranger, [base], {}, owner("Approval", base), far), lateAbroad = signed(stranger, [base], {}, owner("Approval", base, "1"), far);
  const altered = write("commit", edited(read(signed(key, [base], {}, owner("Approval", base))), "\n\nsign\n", "\n\nsigh\n"));
  await expect([
    ["a date from 2^63", audit(late, { keys }), 1, stop(late)],
    ["the same for another repository", audit(lateAbroad, { keys }), 0],
    ["a signature over another message", audit(altered, { keys }), 1, stop(altered)],
  ]);
  if (process.platform === "win32") return;
  const decided = signed(key, [base], { [ZONE]: adr(["src/auth"], ["WP-1", "WP-2"]) }, owner("Fence", base));
  const after = change([decided], { [ZONE]: adr(["src/auth", "src/more"], ["WP-1"]) });
  await expect(BROKEN.map((script) => {
    const PATH = pathWith(t, script);
    return [`${script}`, audit(after, { keys, env: { PATH } }), 1, stop(decided)];
  }));
});

test("scope audit takes only a whole list of signers, in either object format", { skip: noKeygen }, async (t) => {
  const { dir, signed, base, audit } = zoned(t, "sha256"), key = makeKey("sk-ssh-ed25519@openssh.com");
  const head = signed(key, [base], { "src/auth/a": "2" }, owner("Approval", base)), raw = key.line.replace("owner ", "");
  const under = (name, text) => { writeFileSync(join(dir, name), text); return audit(head, { keys: join(dir, name) }); };
  await expect([
    ["sha256", under("whole", `${key.line}\n`), 0],
    ["no list", audit(head, { keys: "no\u202ewhere" }), 2, /--keys: ENOENT.*no[ -~]+where/], ["a folder", audit(head, { keys: "." }), 2, /--keys: /],
    ["empty", under("empty", ""), 2, /holds no key/], ["comments", under("comments", "# none\n\n"), 2, /holds no key/],
    ["raw", under("raw", `${key.line}\n${raw}\n`), 2, /--keys: line 2 of the list of signers is no key line/],
    ["cut", under("cut", key.line), 2, /does not end in a line feed/],
  ]);
});
