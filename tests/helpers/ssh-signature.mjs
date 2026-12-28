// SSH keys and signatures made here, byte by byte: `ssh-keygen` makes no `sk-`
// signature without the device, no certificate of an `sk-` key without one, and
// none of the malformed ones the shared vectors need. Run as a program it prints
// `scripts/audit/recipes/vectors.txt` anew, under new keys.
import { createHash, generateKeyPairSync, randomBytes, sign as signWith } from "node:crypto";
import { fileURLToPath } from "node:url";

const latin1 = (text) => Buffer.from(text, "latin1");
const digest = (name, bytes) => createHash(name).update(bytes).digest();
export function string(value) {
  const bytes = Buffer.from(value), length = Buffer.alloc(4);
  length.writeUInt32BE(bytes.length);
  return Buffer.concat([length, bytes]);
}
function mpint(bytes) {
  const from = bytes.findIndex((byte) => byte !== 0), digits = bytes.subarray(from);
  return string(digits[0] >= 0x80 ? Buffer.concat([Buffer.alloc(1), digits]) : digits);
}

const CURVES = { nistp256: ["P-256", "sha256"], nistp384: ["P-384", "sha384"], nistp521: ["P-521", "sha512"] };
export const TYPES = [
  "ssh-ed25519", "sk-ssh-ed25519@openssh.com", "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384", "ecdsa-sha2-nistp521",
  "sk-ecdsa-sha2-nistp256@openssh.com", "ssh-rsa",
];

// { type, fields, blob, line, sign(data, flags) }: `fields` is the blob after its
// type, `line` the key as an allowed_signers text holds it.
export function makeKey(type) {
  const isSk = type.startsWith("sk-"), curve = /nistp\d+/.exec(type)?.[0];
  const pair = curve ? generateKeyPairSync("ec", { namedCurve: CURVES[curve][0] })
    : generateKeyPairSync(type === "ssh-rsa" ? "rsa" : "ed25519", { modulusLength: 2048 });
  const jwk = pair.publicKey.export({ format: "jwk" }), part = (name) => Buffer.from(jwk[name], "base64url");
  const own = curve ? [string(curve), string(Buffer.concat([Buffer.from([4]), part("x"), part("y")]))]
    : type === "ssh-rsa" ? [mpint(part("e")), mpint(part("n"))] : [string(part("x"))];
  const fields = Buffer.concat([...own, ...(isSk ? [string("ssh:")] : [])]), blob = Buffer.concat([string(type), fields]);

  function raw(data) {
    if (!curve) return signWith(type === "ssh-rsa" ? "sha512" : null, data, pair.privateKey);
    const rs = signWith(CURVES[curve][1], data, { key: pair.privateKey, dsaEncoding: "ieee-p1363" }), half = rs.length / 2;
    return Buffer.concat([mpint(rs.subarray(0, half)), mpint(rs.subarray(half))]);
  }
  // A security key signs its application, a flag byte (1: it was touched), a
  // counter and the digest of the data.
  function sign(data, flags = 1) {
    if (!isSk) return Buffer.concat([string(type === "ssh-rsa" ? "rsa-sha2-512" : type), string(raw(data))]);
    const tail = Buffer.from([flags, 0, 0, 0, 7]);
    return Buffer.concat([string(type), string(raw(Buffer.concat([digest("sha256", "ssh:"), tail, digest("sha256", data)]))), tail]);
  }
  return { type, fields, blob, line: `owner ${type} ${blob.toString("base64")}`, sign };
}

// The key's certificate by an authority of its own, valid for ever.
export function certify(key) {
  const authority = makeKey("ssh-ed25519"), always = Buffer.alloc(8, 0xff);
  const type = /@openssh\.com$/.test(key.type) ? key.type.replace("@", "-cert-v01@") : `${key.type}-cert-v01@openssh.com`;
  const body = Buffer.concat([string(type), string(randomBytes(32)), key.fields, Buffer.alloc(8), Buffer.from([0, 0, 0, 1]),
    string("vector"), string(string("owner")), Buffer.alloc(8), always, string(""), string(""), string(""), string(authority.blob)]);
  return { ...key, type, blob: Buffer.concat([body, string(authority.sign(body))]) };
}

// The armoured signature of `message`, without a line ending after it.
export function armour(key, message, { namespace = "git", flags } = {}) {
  const about = Buffer.concat([string(namespace), string(""), string("sha512")]), magic = latin1("SSHSIG");
  const signature = key.sign(Buffer.concat([magic, about, string(digest("sha512", message))]), flags);
  const blob = Buffer.concat([magic, Buffer.from([0, 0, 0, 1]), string(key.blob), about, string(signature)]);
  return ["-----BEGIN SSH SIGNATURE-----", ...blob.toString("base64").match(/.{1,70}/g), "-----END SSH SIGNATURE-----"].join("\n");
}

const EMPTY_TREE = {
  sha1: "4b825dc642cb6eb9a060e54bf8d69288fbee4904", sha256: "6ef19b41225c5369f1c104d45d8d85efa9b057b53b14b4b9b939dd74decc5321",
};
// A commit's bytes before it is signed.
export function commitText({ format = "sha1", parent = null, author = "Owner <owner@example.com>", date = "1700000000", message = "vector\n" } = {}) {
  const who = `${author} ${date} +0000`;
  return latin1(`tree ${EMPTY_TREE[format]}\n${parent ? `parent ${parent}\n` : ""}author ${who}\ncommitter ${who}\n\n${message}`);
}

// The commit with `value` in a header, as git writes it: after `before`'s header
// when given, else as the last one.
export function withHeader(commit, value, { name = "gpgsig", before = "\n", next = "\n " } = {}) {
  const at = before === "\n" ? commit.indexOf("\n\n") + 1 : commit.indexOf(before);
  return Buffer.concat([commit.subarray(0, at), latin1(`${name} ${value.split("\n").join(next)}\n`), commit.subarray(at)]);
}

const HEAD = `# The signature vectors that the audit closure and the owner's recipes must judge
# alike (scope ADR, sections 3 and 4). Made by tests/helpers/ssh-signature.mjs,
# with keys kept nowhere. One record a line, its fields apart by one space:
#   list <name> <answer> <bytes>
#     an allowed_signers text: the number of keys it lists, none of them twice,
#     or "unreadable"
#   commit <name> <format> <recipe> <closure> <bytes>
#     a commit judged under the list "signers", in a repository of that object
#     format: "good", "none", or "stop" where the closure gives no answer; "-"
#     where the recipe never judges one, or its answer is not settled yet
# <bytes> are what the shell's printf '%b' makes of the field: a backslash is
# doubled, and a byte outside the printable ASCII is \\0 and three octal digits, as
# is a space at either end.
`;
export function escapeVector(bytes) {
  const octal = (c) => `\\0${c.charCodeAt(0).toString(8).padStart(3, "0")}`;
  return bytes.toString("latin1").replace(/\\/g, "\\\\").replace(/[^ -~]/g, octal).replace(/^ | $/g, octal);
}
// [{ kind, name, answers, bytes }]
export function readVectors(text) {
  return text.split("\n").filter((line) => line && !line.startsWith("#")).map((line) => {
    const count = line.startsWith("commit ") ? 5 : 3, parts = line.split(" "), [kind, name, ...answers] = parts.slice(0, count);
    const bytes = parts.slice(count).join(" ").replace(/\\(\\|0[0-7]{3})/g, (_, code) => (code === "\\" ? "\\" : String.fromCharCode(parseInt(code, 8))));
    return { kind, name, answers, bytes: latin1(bytes) };
  });
}

function makeVectors() {
  const out = [], put = (...fields) => out.push(fields.join(" ").trimEnd());
  const list = (name, answer, text) => put("list", name, answer, escapeVector(Buffer.from(text)));
  const commit = (name, recipe, closure, bytes, format = "sha1") => put("commit", name, format, recipe, closure, escapeVector(bytes));
  const keys = new Map(TYPES.map((type) => [type, makeKey(type)])), short = (type) => type.replace("@openssh.com", "");
  const owner = keys.get("ssh-ed25519"), sk = keys.get("sk-ssh-ed25519@openssh.com"), rsa = keys.get("ssh-rsa"), ec = keys.get("ecdsa-sha2-nistp256");
  const base64 = (bytes) => bytes.toString("base64"), line = (type, ...parts) => `owner ${type} ${base64(Buffer.concat(parts))}\n`;

  list("signers", keys.size, [...keys.values()].map((key) => `${key.line}\n`).join(""));
  list("empty", 0, "");
  list("comments-alone", 0, "# the owner's keys\n\n#\n");
  list("comment-not-ascii", 1, `# cl\u00e9 \u201cowner\u201d\n\n${owner.line}\n`);
  list("comment-after-key", 1, `${owner.line} laptop, 2026\n`);
  list("comment-led-by-space", 1, `${owner.line}  laptop\n`);
  list("comment-empty", 1, `${owner.line} \n`);
  const [, type, code] = owner.line.split(" ");
  list("comment-of-every-mark", 1, `${owner.line} a~!#$%&'()*+,-./:;<=>?@[\\]^_\`{|}\n`);
  list("principal-of-every-mark", 1, `Owner_1+git@ex-ample.com ${type} ${code}\n`);
  const [e, n] = [rsa.fields.subarray(0, 7), rsa.fields.subarray(11)], modulus = (bits, lead = 0) => {
    const bytes = randomBytes(Math.ceil(bits / 8)), top = (bits - 1) % 8;
    bytes[0] = (bytes[0] & ((1 << top) - 1)) | (1 << top);
    return string(top === 7 || lead ? Buffer.concat([Buffer.alloc(lead || 1), bytes]) : bytes);
  };
  list("rsa-1024", 1, line("ssh-rsa", string("ssh-rsa"), e, modulus(1024)));
  list("rsa-needless-zero", 1, line("ssh-rsa", string("ssh-rsa"), e, string(Buffer.concat([Buffer.alloc(1), n]))));
  list("sk-other-application", 1, line(sk.type, string(sk.type), sk.fields.subarray(0, 36), string("ssh:waypost")));
  list("sk-application-last-nul", 1, line(sk.type, string(sk.type), sk.fields.subarray(0, 36), string("ssh:\0")));

  const bad = (name, text) => list(name, "unreadable", text);
  bad("no-principal", `${type} ${code} owner@example.com\n`);
  bad("option-namespaces", `owner namespaces="git" ${type} ${code}\n`);
  bad("option-valid-before", `owner valid-before=20300101 ${type} ${code}\n`);
  bad("option-cert-authority", `owner cert-authority ${type} ${code}\n`);
  bad("crlf", `${owner.line}\r\n`);
  bad("cr-in-comment-line", `# owner\r\n${owner.line}\n`);
  bad("nul-in-comment-line", `# owner\0\n${owner.line}\n`);
  bad("comment-line-led-by-space", ` # owner\n${owner.line}\n`);
  bad("nul-in-key-line", `${owner.line} a\0b\n`);
  bad("no-last-line-feed", owner.line);
  bad("good-key-then-bad-line", `${owner.line}\nowner\n`);
  bad("line-of-spaces", `  \n${owner.line}\n`);
  bad("led-by-space", ` ${owner.line}\n`);
  bad("two-spaces", `owner  ${type} ${code}\n`);
  bad("tab", `owner\t${type} ${code}\n`);
  bad("quote-in-comment", `${owner.line} the "laptop"\n`);
  bad("comment-of-key-not-ascii", `${owner.line} cl\u00e9\n`);
  bad("comment-of-key-with-del", `${owner.line} a\x7f\n`);
  bad("quoted-principal", `"owner" ${type} ${code}\n`);
  bad("principal-of-any-name", `* ${type} ${code}\n`);
  bad("principal-of-two-names", `owner,other ${type} ${code}\n`);
  bad("principal-negated", `!owner ${type} ${code}\n`);
  bad("principal-not-ascii", `own\u00e9r ${type} ${code}\n`);
  bad("no-key", `owner ${type}\n`);
  bad("key-then-other-mark", `${owner.line}!\n`);
  const padded = base64(sk.blob), last = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  bad("type-dot-replaced", `owner sk-ssh-ed25519@opensshXcom ${padded}\n`);
  bad("padding-missing", `owner ${sk.type} ${padded.replace(/=+$/, "")}\n`);
  bad("padding-of-three", `owner ${sk.type} ${padded.replace(/=+$/, "===")}\n`);
  bad("spare-bits-set", `owner ${sk.type} ${padded.replace(/(.)(=+)$/, (_, c, rest) => last[last.indexOf(c) + 1] + rest)}\n`);
  bad("type-not-the-blobs", `owner ssh-rsa ${code}\n`);
  bad("type-dss", line("ssh-dss", string("ssh-dss"), modulus(1024), modulus(160), modulus(1024), modulus(1024)));
  const certified = certify(owner);
  bad("type-certificate", `owner ${certified.type} ${base64(certified.blob)}\n`);
  bad("blob-names-rsa-sha2-512", line("ssh-rsa", string("rsa-sha2-512"), rsa.fields));
  bad("blob-type-with-nul", line(type, string(`${type}\0`), owner.fields));
  bad("blob-curve-with-nul", line(ec.type, string(ec.type), string("nistp256\0"), ec.fields.subarray(12)));
  bad("blob-curve-another", line(ec.type, string(ec.type), string("nistp384"), ec.fields.subarray(12)));
  bad("blob-byte-after", line(type, owner.blob, Buffer.alloc(1)));
  bad("blob-field-after", line(type, owner.blob, string("")));
  bad("blob-cut", line(type, owner.blob.subarray(0, -1)));
  bad("ed25519-of-31-bytes", line(type, string(type), string(owner.fields.subarray(4, 35))));
  bad("ed25519-of-33-bytes", line(type, string(type), string(Buffer.concat([owner.fields.subarray(4), Buffer.alloc(1)]))));
  bad("rsa-1023", line("ssh-rsa", string("ssh-rsa"), e, modulus(1023)));
  bad("rsa-16385", line("ssh-rsa", string("ssh-rsa"), e, modulus(16385)));
  bad("rsa-sign-bit", line("ssh-rsa", string("ssh-rsa"), e, string(n.subarray(1))));
  bad("rsa-in-2050-bytes", line("ssh-rsa", string("ssh-rsa"), e, string(Buffer.concat([Buffer.alloc(2050 - n.length), n]))));
  const q = ec.fields.subarray(16), off = Buffer.from(q);
  off[64] ^= 1;
  bad("point-off-curve", line(ec.type, string(ec.type), string("nistp256"), string(off)));
  bad("point-compressed", line(ec.type, string(ec.type), string("nistp256"), string(Buffer.concat([Buffer.from([2 + (q[64] & 1)]), q.subarray(1, 33)]))));
  bad("point-needless-zero", line(ec.type, string(ec.type), string("nistp256"), string(Buffer.concat([q.subarray(0, 33), Buffer.alloc(1), q.subarray(33)]))));
  bad("sk-no-application", line(sk.type, string(sk.type), sk.fields.subarray(0, 36)));
  bad("sk-application-with-nul", line(sk.type, string(sk.type), sk.fields.subarray(0, 36), string("ssh:\0x")));

  const plain = commitText(), changed = commitText({ message: "vectos\n" });
  for (const key of keys.values()) commit(`good-${short(key.type)}`, "good", "good", withHeader(plain, armour(key, plain)));
  for (const key of keys.values()) commit(`changed-${short(key.type)}`, "none", "stop", withHeader(changed, armour(key, plain)));
  for (const key of keys.values()) commit(`certificate-${short(key.type)}`, "none", "none", withHeader(plain, armour(certify(key), plain)));
  const signed = armour(owner, plain), none = (name, bytes) => commit(name, "none", "none", bytes);
  commit("sk-not-touched", "good", "good", withHeader(plain, armour(sk, plain, { flags: 0 })));
  const odd = commitText({ message: "gpgsig -----BEGIN SSH SIGNATURE-----\n\n no\\0101 line feed at the end" });
  const merge = latin1(`tree ${EMPTY_TREE.sha1}\nparent ${"1".repeat(40)}\nparent ${"2".repeat(40)}
author Andr\xc3\xa9 <owner@example.com> 1700000000 +0000\ncommitter Andr\xc3\xa9 <owner@example.com> 1700000000 +0000
encoding ISO-8859-1\nmergetag object ${"2".repeat(40)}\n type commit\n tag v1\n tagger O <o@example.com> 1700000000 +0000\n \n text\n\nvector\n`);
  for (const [name, bytes] of [["header-named-in-message", odd], ["headers-of-a-merge", merge],
    ["message-empty", commitText({ message: "" })], ["message-crlf", commitText({ message: "a\r\n\r\nb\r\n" })]]) {
    commit(name, "good", "good", withHeader(bytes, armour(owner, bytes)));
  }
  none("unsigned", plain);
  none("key-not-listed", withHeader(plain, armour(makeKey("ssh-ed25519"), plain)));
  none("armour-crlf", withHeader(plain, signed.replaceAll("\n", "\r\n")));
  none("armour-pgp", withHeader(plain, signed.replaceAll("SSH SIGNATURE", "PGP SIGNATURE")));
  none("armour-of-nothing", withHeader(plain, "-----BEGIN SSH SIGNATURE-----\nAAAA\n-----END SSH SIGNATURE-----"));
  none("nul-in-armour", withHeader(plain, `${signed}\0`));
  commit("armour-wrapped-otherwise", "good", "good", withHeader(plain, signed.replace(/^(.{30})(.*)$/m, "$1\n$2").replace(/\n(.{60})(.*)\n/, "\n$1\n$2\n")));
  none("header-twice", withHeader(withHeader(plain, signed), signed));
  none("header-of-sha256", withHeader(plain, signed, { name: "gpgsig-sha256" }));
  none("header-of-both", withHeader(withHeader(plain, signed), signed, { name: "gpgsig-sha256" }));
  none("header-of-both-ours-last", withHeader(withHeader(plain, signed, { name: "gpgsig-sha256" }), signed));
  none("no-blank-line", withHeader(plain, signed).subarray(0, -("\nvector\n".length)));
  none("header-continued-by-tab", withHeader(plain, signed, { next: "\n\t" }));
  none("header-before-tree", withHeader(plain, signed, { before: "tree " }));
  const child = commitText({ parent: "1".repeat(40) });
  none("header-before-parent", withHeader(child, armour(owner, child), { before: "parent " }));
  none("header-before-committer", withHeader(plain, signed, { before: "committer " }));
  const nul = commitText({ author: "Own\0er <owner@example.com>" });
  none("nul-in-headers", withHeader(nul, armour(owner, nul)));
  commit("other-namespace", "none", "stop", withHeader(plain, armour(owner, plain, { namespace: "file" })));
  const far = commitText({ date: "9223372036854775808" });
  commit("date-2-63", "-", "stop", withHeader(far, armour(owner, far)));
  commit("date-2-63-key-not-listed", "-", "stop", withHeader(far, armour(makeKey("ssh-ed25519"), far)));
  commit("date-2-63-unsigned", "-", "none", far);
  const wide = commitText({ format: "sha256" }), ours = armour(owner, wide), its = { name: "gpgsig-sha256" };
  commit("sha256-good", "-", "good", withHeader(wide, ours, its), "sha256");
  commit("sha256-header-twice", "-", "none", withHeader(withHeader(wide, ours, its), ours, its), "sha256");
  commit("sha256-header-of-sha1", "-", "none", withHeader(wide, ours), "sha256");
  return `${HEAD}${out.join("\n")}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.stdout.write(makeVectors());
