// waypost audit closure — scope-audit.mjs
// The required check (scope ADR, §3), in the repository of the working directory:
//   node scope-audit.mjs --base <B> --head <h> --keys <file> --repository <id>
// It writes the review's body, or `refused <reason>` alone with more on stderr, and
// exits 0 when the rule passes, 4 when it refuses, 2 when it was not called as above
// or the head lacks the base. Any other status is no answer: a git that fails, or a
// signature that cannot be read, throws before anything is written; a body that
// cannot be written whole throws after a part of it.
import { readFileSync, writeSync } from "node:fs";
import { isRepositoryId } from "./forms.mjs";
import { openRepository } from "./git.mjs";
import { gitHistory } from "./history.mjs";
import { review } from "./review.mjs";
import { signatureCheck } from "./signatures.mjs";
import { escapeText } from "./text.mjs";

const NAMES = ["--base", "--head", "--keys", "--repository"];
const isId = (text) => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(text);

// The four values in the order of NAMES, or null.
function readArguments(args) {
  const isWhole = args.length === 2 * NAMES.length && NAMES.every((name) => args.indexOf(name) % 2 === 0);
  const values = NAMES.map((name) => args[args.indexOf(name) + 1]), [base, head, , repository] = values;
  return isWhole && isId(base) && isId(head) && isRepositoryId(repository) ? values : null;
}

function refuse(verdict, reason, why) {
  process.stderr.write(`scope-audit: ${why}\n`);
  return { verdict, body: [Buffer.from(`refused ${reason}\n`)] };
}

function audit(args) {
  const values = readArguments(args);
  if (!values) return refuse(2, "arguments", "it takes --base <full id> --head <full id> --keys <file> --repository <number>, each once");
  const [base, head, keys, repository] = values, git = openRepository("."), history = gitHistory(git);
  let signed;
  // Only the list is read here; a signature is asked about later, outside.
  try { signed = signatureCheck(git, readFileSync(keys)); } catch (e) { return refuse(2, "keys", `the keys of the base: ${escapeText(e.message)}`); }
  if (!history.isWithin(base, head)) return refuse(2, "behind", "the head does not hold the base: update the branch");
  return review({ history, base, head, signed, repository })
    ?? refuse(4, "size", "the review is over 64 MiB: split the pull request, or shorten the ADRs over its paths");
}

const { verdict, body } = audit(process.argv.slice(2)), bytes = Buffer.concat(body);
// `process.stdout` does not look whether a file took all of it.
for (let at = 0; at < bytes.length;) at += writeSync(1, bytes, at);
process.exitCode = verdict;
