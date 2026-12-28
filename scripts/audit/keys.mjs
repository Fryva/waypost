// waypost audit closure — keys.mjs
// The owner's public keys (scope ADR, §3): the one closed form of the signers'
// list, and a key read from its wire form as `ssh-keygen -l` reads it. The list
// must read whatever the owner's recipe takes, or it would stop every run once it
// lands; `recipes/vectors.txt` holds both to the same answers.
import { createPublicKey } from "node:crypto";

// Each reads one field of a key's blob and gives it in its usual spelling, or
// null when OpenSSH refuses it.
const exactly = (name) => (field) => (field.toString("latin1") === name ? field : null);
const edwards = (field) => (field.length === 32 ? field : null);

function application(field) {
  const name = field.at(-1) === 0 ? field.subarray(0, -1) : field;
  return name.includes(0) ? null : name;
}

const integer = (least) => (field) => {
  if (field.length > 2049 || field[0] >= 0x80) return null;
  const from = field.findIndex((byte) => byte !== 0), digits = field.subarray(from < 0 ? field.length : from);
  const bits = digits.length ? digits.length * 8 - (Math.clz32(digits[0]) - 24) : 0;
  return bits >= least && bits <= 16384 ? digits : null;
};

const point = (crv, size) => (field) => {
  if (field.length !== 1 + 2 * size || field[0] !== 4) return null;
  const [x, y] = [field.subarray(1, 1 + size), field.subarray(1 + size)].map((n) => n.toString("base64url"));
  // Node refuses a point that is not on the curve.
  try { createPublicKey({ format: "jwk", key: { kty: "EC", crv, x, y } }); } catch { return null; }
  return field;
};

// What follows the type's own name in the blob of each type of the closed list.
const TYPES = new Map([
  ["ssh-ed25519", [edwards]],
  ["sk-ssh-ed25519@openssh.com", [edwards, application]],
  ["ecdsa-sha2-nistp256", [exactly("nistp256"), point("P-256", 32)]],
  ["ecdsa-sha2-nistp384", [exactly("nistp384"), point("P-384", 48)]],
  ["ecdsa-sha2-nistp521", [exactly("nistp521"), point("P-521", 66)]],
  ["sk-ecdsa-sha2-nistp256@openssh.com", [exactly("nistp256"), point("P-256", 32), application]],
  ["ssh-rsa", [integer(0), integer(1024)]],
]);

// The strings a blob consists of, each after its length in four bytes, or null.
export function fieldsOf(blob) {
  const fields = [];
  for (let at = 0; at < blob.length;) {
    if (blob.length - at < 4) return null;
    const end = at + 4 + blob.readUInt32BE(at);
    if (end > blob.length) return null;
    fields.push(blob.subarray(at + 4, end));
    at = end;
  }
  return fields;
}

// The key a blob holds, as "<type> <fields in hex>", the same for every spelling
// of it; null when it is no key of the closed list.
export function decodeKey(blob) {
  const [name, ...fields] = fieldsOf(blob) ?? [], type = name?.toString("latin1"), readers = TYPES.get(type);
  if (!readers || readers.length !== fields.length) return null;
  const read = fields.map((field, i) => readers[i](field));
  return read.includes(null) ? null : [type, ...read.map((field) => field.toString("hex"))].join(" ");
}

const KEY_LINE = /^[A-Za-z0-9._@+-]+ ([a-z0-9@.-]+) ([A-Za-z0-9+/]+={0,2})(?: [\x20\x21\x23-\x7E]*)?$/;

// The keys an `allowed_signers` text lists, as decodeKey gives them. Any line
// that is neither a comment nor a key makes the whole list unreadable, since
// git would pass over it with no more than a line on stderr.
export function readSigners(bytes) {
  const lines = bytes.toString("latin1").split("\n"), keys = new Set();
  if (lines.pop() !== "") throw new Error("the list of signers does not end in a line feed");
  for (const [i, line] of lines.entries()) {
    if (/[\r\0]/.test(line)) throw new Error(`line ${i + 1} of the list of signers holds a CR or a NUL`);
    if (line === "" || line.startsWith("#")) continue;
    const [, type, base64] = KEY_LINE.exec(line) ?? [], blob = Buffer.from(base64 ?? "", "base64");
    const key = blob.toString("base64") === base64 ? decodeKey(blob) : null;
    if (!key?.startsWith(`${type} `)) throw new Error(`line ${i + 1} of the list of signers is no key line`);
    keys.add(key);
  }
  return keys;
}
