// waypost audit closure — signatures.mjs
// Whether the owner signed a commit (scope ADR, §3): the commit's own form, then
// the exit code of `git verify-commit`, then the key the signature names. What
// gives no answer is an error, never "unsigned": a fence commit taken for
// unsigned would free the paths it pins.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeKey, fieldsOf, readSigners } from "./keys.mjs";

const ARMOUR = "-----BEGIN SSH SIGNATURE-----";

// The armoured signature of a commit in the one form git writes, or null: a single
// signature header, that of the repository's object format, last before the blank
// line. Git reads some other forms too, but not always as what was signed.
function signatureOf(commit, idLength) {
  const end = commit.indexOf("\n\n");
  if (end === -1) return null;
  // A header goes on in the lines that begin with a space.
  const headers = commit.toString("latin1", 0, end).split(/\n(?! )/), last = headers.at(-1);
  const name = idLength === 64 ? "gpgsig-sha256" : "gpgsig";
  if (headers.filter((header) => header.startsWith("gpgsig")).length !== 1) return null;
  if (!last.startsWith(`${name} ${ARMOUR}`) || last.includes("\r") || headers.some((header) => header.includes("\0"))) return null;
  return last.slice(name.length + 1).replaceAll("\n ", "\n");
}

// The key a signature names, spelled as in the list of signers, or null. Six bytes
// of a fixed word and four of a version come before the first field, the key.
function namedKey(signature) {
  const [base64] = signature.slice(ARMOUR.length).split("\n-----END ");
  const [key] = fieldsOf(Buffer.from(base64, "base64").subarray(10)) ?? [];
  return key ? decodeKey(key) : null;
}

// `signed` for judge(), under the keys of an `allowed_signers` text. `git` comes
// from openRepository().
export function signatureCheck(git, list) {
  const keys = readSigners(list);
  if (!keys.size) throw new Error("the list of signers holds no key");

  // Git picks the program by the armour, so the two for other kinds of signature
  // lead nowhere, and no setting of the user's changes the answer. It reads the
  // very bytes that were read above.
  function verifies(id) {
    const dir = mkdtempSync(join(tmpdir(), "waypost-signers-"));
    const signers = join(dir, "signers"), absent = join(dir, "absent");
    try {
      writeFileSync(signers, list);
      return git(["-c", "gpg.format=ssh", "-c", `gpg.openpgp.program=${absent}`, "-c", `gpg.x509.program=${absent}`,
        "-c", `gpg.ssh.allowedSignersFile=${signers}`, "-c", "gpg.ssh.program=ssh-keygen",
        "-c", "gpg.minTrustLevel=undefined", "-c", `gpg.ssh.revocationFile=${absent}`, "verify-commit", id], { no: 1 }) !== null;
    } catch (e) {
      throw new Error(`the signature of ${id} gives no answer: ${e.message}`);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  }

  return (id) => {
    const signature = signatureOf(git(["cat-file", "commit", id]), id.length);
    if (signature === null) return false;
    if (verifies(id)) return true;
    // Git says the same of a bad signature and of an ssh-keygen that does not run.
    if (keys.has(namedKey(signature))) {
      throw new Error(`the signature of ${id} gives no answer: it names a listed key and does not verify. Either ssh-keygen does not work here, or the commit is not as it was signed; git itself changes text that is not UTF-8 after signing it`);
    }
    return false;
  };
}
