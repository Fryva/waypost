// waypost — commit-scope.mjs
// `waypost commit` under the scope rule (the scope ADR, §5). The commit to come is
// written as an object no ref names and read by judge() like any other, so there
// is no local copy of the rule; git's own cleanup removes the object. Locally
// nothing is trusted: the required check has the last word, so a check that cannot
// run warns and lets the commit through.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { escapeText } from "./audit/text.mjs";
import { readTrailers } from "./audit/trailers.mjs";
import { parseFrontmatter, projectRoot, storyPathOf } from "./lib.mjs";
import { claimedStory, explain, isZoned, localBases, localVerdict, openHistory, repositoryPath, zonesAt } from "./scope.mjs";
import { real } from "./doctor-scope.mjs";

const WAYS_OUT = " Put each path back as it is there, take the commits named here off the branch,\n  or ask the owner to approve (for an ADR, with a signed fence commit).";
const said = (bytes) => bytes?.toString("utf8").trim() ?? "";
const indented = (lines) => lines.map((line) => `\n  ${line}`).join("");
const oursIn = (trailers) => trailers.filter(([key]) => /^waypost-/i.test(key));
const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The tree the commit will have, or null for an index with unmerged entries, over
// which git refuses in its own words. `only`: the paths of `git commit --only`,
// taken from the working tree onto HEAD as git itself does; null for the index `io`
// names, others' staged paths included.
function treeToCommit(git, io, head, only) {
  const run = (args, opts) => {
    const r = git(args, opts);
    if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${escapeText((r.stderr || r.error?.message || "").split("\n")[0])}`);
    return r.stdout.trim();
  };
  if (!only) return run(["ls-files", "--unmerged"], io) ? null : run(["write-tree"], io);
  const own = { env: { ...io.env, GIT_INDEX_FILE: join(dirname(io.env.GIT_INDEX_FILE), "only") } };
  run(["read-tree", head ?? "--empty"], own);
  run(["update-index", "--add", "--remove", "--replace", "-z", "--stdin"], { ...own, input: only.map((path) => `${path}\0`).join("") });
  return run(["write-tree"], own);
}

// The commit about to be made, ready to be judged, or null where no zone, no
// candidate and no pin is in sight. `git` is commit.mjs's own, with the caller's
// index and filters; `mergeHead` names the file of a merge in progress, or is null;
// `trial` lists the commits of a merge only tried out, which nothing has started.
export function openPending({ git, io, only, mergeHead, trial = null }) {
  const { git: read, history } = openHistory(projectRoot());
  const headOf = () => said(read(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"], { no: 1 })) || null;
  // MERGE_HEAD names an annotated tag by the tag's own id.
  const peeled = (id) => said(read(["rev-parse", "--verify", `${id}^{commit}`]));
  const head = headOf(), merged = trial ?? (mergeHead ? readFileSync(mergeHead, "utf8").split("\n").filter(Boolean).map(peeled) : []);
  const parents = head ? [head, ...merged] : [];
  const tree = treeToCommit(git, io, head, only);
  if (tree === null) return null;
  const bases = localBases(read, parents);
  if (![...bases, tree].some((id) => isZoned(history, id))) return null;
  const branch = said(read(["symbolic-ref", "--quiet", "HEAD"], { no: 1 })).replace(/^refs\/heads\//, "");

  // The verdict on a commit, in words: { refused, warned, noted }, "" for nothing,
  // with the `base` it was judged against. `paths`: those refused that may go back
  // to it; one an owner signed may not, it would undo the decision. `byStory`: the
  // pending commit is itself among those that wanted a story.
  function verdictOn(id, from, against, pending = null) {
    const { zones, proposed } = zonesAt(history, against);
    const verdict = (set) => localVerdict({ history, bases: against, zones: set, head: id, from });
    const { base, refused, warned } = verdict(zones);
    // Only a zone waits for its ADR to be accepted.
    const later = proposed.zones.length && !refused.length ? verdict(proposed).refused.filter(({ kind }) => kind === "zone") : [];
    const signed = new Set(refused.filter(({ kind }) => kind === "pin").map(({ path }) => path));
    const text = (list) => (list.length ? indented(explain(list, pending)) : "");
    return {
      base,
      paths: refused.map(({ path }) => path).filter((path) => !signed.has(path)),
      refused: refused.length ? `${text(refused)}\n  Judged against ${base.slice(0, 12)}.` : "",
      byStory: refused.some(({ kind, commits }) => kind === "zone" && commits.includes(pending)),
      warned: text(warned),
      noted: text(later),
    };
  }

  return {
    // The story this session has claimed, for a commit that names none. One already
    // done in the bases opens no zone, and the claim on it is a leftover.
    claim(vault) {
      const story = claimedStory(vault), file = story && storyPathOf(story, vault);
      const path = file && repositoryPath(real(said(read(["rev-parse", "--show-toplevel"]))), file);
      const ids = path ? bases.map((base) => history.tree(base).get(Buffer.from(path).toString("latin1"))?.split(" ")[1]).filter(Boolean) : [];
      const isDone = (bytes) => String(parseFrontmatter(bytes.toString("utf8")).data?.status).toLowerCase() === "done";
      return { story, isDone: ids.length > 0 && [...history.blobs(ids, isDone).values()].every(Boolean) };
    },

    // Why the message is not one to commit, or null. `composed` are the trailers
    // Waypost wrote: with the author's own beside them it would not be plain which
    // story the commit names, and an owner's line is the owner's alone.
    messageProblem(author, message, composed) {
      const line = /^[ \t]*(waypost-scope-[\w-]*)[ \t]*:/im.exec(author);
      if (line) return `a line of the message begins with "${line[1]}:", which only the owner writes. Reword the line.`;
      const found = oursIn(readTrailers([Buffer.from(message)])[0]);
      if (isSame(found, oursIn(composed))) return null;
      const extra = found.filter((pair) => !composed.some((own) => isSame(own, pair))).map(([key]) => escapeText(key));
      return `the Waypost-* trailers of the message are not the ones Waypost writes${extra.length ? ` (${extra.join(", ")})` : ""}. Leave them out: a story is named with --story, a task with --task.`;
    },

    judge(message) {
      // The name is not read by anything; without one git would ask for the user's.
      const id = said(read(["-c", "user.name=waypost", "-c", "user.email=waypost", "commit-tree", tree, ...parents.flatMap((p) => ["-p", p]), "-F", "-"], { input: message }));
      return verdictOn(id, parents[0] ?? null, bases, id);
    },

    // What to do about a refusal. A refused merge stays in progress, and `git merge
    // --abort` is not named: it would also reset what other sessions staged. The
    // paths go to git in a file, since a shell would read a name as it likes, and
    // the file is named by the base, so an older refusal's command never puts newer
    // paths back to an older base.
    waysOut({ base, paths }) {
      if (trial) return " The merge itself would stop here, stay in progress and say how to go on.";
      if (!mergeHead) return WAYS_OUT;
      const owner = "ask the owner to approve; for an ADR, commit the merge with plain git, and the owner signs an empty fence commit on top.";
      if (!paths.length) return ` The merge is still in progress:\n  ${owner}`;
      const name = `waypost/restore-paths-${base}`, file = said(read(["rev-parse", "--path-format=absolute", "--git-path", name]));
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.from(paths.map((path) => `${path}\0`).join(""), "latin1"));
      return " The merge is still in progress. To leave these paths as they are there, run"
        + `\n    git -C "$(git rev-parse --show-toplevel)" --literal-pathspecs restore --source=${base} --staged --worktree --pathspec-from-file="$(git rev-parse --path-format=absolute --git-path ${name})" --pathspec-file-nul`
        + '\n  and then waypost commit -m "…". A path the merged branch added is removed, and a change this side made of one goes too.'
        + `\n  Or ${owner}`;
    },

    // The commit git says it made, found by its summary line: `[<branch> <id>]`,
    // with words in the user's language between the two. HEAD may be another
    // session's by now.
    reported(stdout) {
      const label = branch ? branch.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&") : "";
      const [, short] = new RegExp(`^\\[${label}[^\\]]* ([0-9a-f]{4,64})\\]`, "m").exec(stdout) ?? [];
      return short ? said(read(["rev-parse", "--verify", "--quiet", `${short}^{commit}`], { no: 1 })) || null : null;
    },

    // What a hook, or another session, made of it: the verdict on what is there now
    // when that is not what was judged, else null.
    recheck(id, composed) {
      const bytes = read(["cat-file", "commit", id]), blank = bytes.indexOf("\n\n"), header = bytes.toString("latin1", 0, blank);
      const made = [...header.matchAll(/^parent ([0-9a-f]+)$/gm)].map(([, parent]) => parent);
      const isAsJudged = header.startsWith(`tree ${tree}\n`) && isSame(made, parents) && isSame(oursIn(readTrailers([bytes.subarray(blank + 2)])[0]), oursIn(composed));
      const verdicts = isAsJudged ? [] : [verdictOn(id, made[0] ?? null, localBases(read, made))];
      const now = headOf();
      if (now !== id && !history.isAncestor(id, now)) {
        if (parents.length && !history.isAncestor(parents[0], now)) {
          return { refused: `\n  HEAD is ${now.slice(0, 12)} now, which holds neither this commit nor its parent: the branch was switched under it.`, warned: "" };
        }
        verdicts.push(verdictOn(now, parents[0] ?? null, bases));
      }
      const refusal = verdicts.find(({ refused }) => refused);
      return refusal ? { ...refusal, refused: refusal.refused + WAYS_OUT } : null;
    },
  };
}
