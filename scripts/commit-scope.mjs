// waypost — commit-scope.mjs
// `waypost commit` under the scope rule (the scope ADR, §5). The commit to come is
// written as an object no ref names and read by judge() like any other, so there
// is no local copy of the rule; git's own cleanup removes the object. Locally
// nothing is trusted: the required check has the last word, so a check that cannot
// run warns and lets the commit through.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { asWord, escapeText, pathAsWord } from "./audit/text.mjs";
import { readTrailers } from "./audit/trailers.mjs";
import { parseFrontmatter, projectRoot, storyPathOf } from "./lib.mjs";
import { claimedStory, explain, isZoned, localBases, localVerdict, openHistory, repositoryPath, zonesAt } from "./scope.mjs";
import { real } from "./doctor-scope.mjs";
import { storyRef } from "./story-ref.mjs";
import { teamOf } from "./team-legacy.mjs";

const WAYS_OUT = " Put each path back as it is there, take the commits named here off the branch,\n  or ask the owner to approve (for an ADR, with a signed fence commit).";
const said = (bytes) => bytes?.toString("utf8").trim() ?? "";
const indented = (lines) => lines.map((line) => `\n  ${line}`).join("");
const oursIn = (trailers) => trailers.filter(([key]) => /^waypost-/i.test(key));
const some = (all, most = 20) => (all.length > most ? [...all.slice(0, most), `and ${all.length - most} more`] : all);
const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The tree the commit will have, or null for an index with unmerged entries, over
// which git refuses in its own words. `only`: the paths of `git commit --only`, put
// onto HEAD as the index `io` names has them; null for all of that index, others'
// staged paths included. The working tree is not read again: `update-index` stops at
// a path behind a folder that became a link, and one such path would leave the whole
// commit unjudged.
function treeToCommit(git, io, head, only) {
  const run = (args, opts) => {
    const r = git(args, opts);
    if (r.status !== 0) throw new Error(`git ${args[0]} failed: ${escapeText((r.stderr || r.error?.message || "").split("\n")[0])}`);
    return r.stdout.trim();
  };
  if (!only) return run(["ls-files", "--unmerged"], io) ? null : run(["write-tree"], io);
  const own = { env: { ...io.env, GIT_INDEX_FILE: join(dirname(io.env.GIT_INDEX_FILE), "only") } };
  run(["read-tree", head ?? "--empty"], own);
  const gone = new Set(only), entries = [];
  for (const record of run(["ls-files", "--stage", "-t", "-z"], io).split("\0")) {
    const tab = record.indexOf("\t"), path = record.slice(tab + 1), [tag, mode, id] = record.slice(0, tab).split(" ");
    // Git passes over an entry kept out of the working tree (S).
    if (gone.delete(path) && tag !== "S") entries.push(`${mode} ${id}\t${path}\0`);
  }
  const none = "0".repeat((entries[0]?.split(/[ \t]/)[1] ?? head ?? "").length || 40);
  run(["update-index", "--add", "--replace", "-z", "--index-info"], { ...own, input: [...[...gone].map((path) => `0 ${none}\t${path}\0`), ...entries].join("") });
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
  // to it; one an owner signed may not, it would undo the decision. `closed`: the
  // zones that let the pending commit's story not in.
  function verdictOn(id, from, against, pending = null) {
    const { zones, proposed } = zonesAt(history, against);
    const verdict = (set) => localVerdict({ history, bases: against, zones: set, head: id, from });
    const { base, refused, warned, returned } = verdict(zones);
    // Only a zone waits for its ADR to be accepted.
    const later = proposed.zones.length && !refused.length ? verdict(proposed).refused.filter(({ kind }) => kind === "zone") : [];
    const signed = new Set(refused.filter(({ kind }) => kind === "pin").map(({ path }) => path));
    const text = (list) => (list.length ? indented(explain(list, pending)) : "");
    return {
      base, zones, returned,
      paths: refused.map(({ path }) => path).filter((path) => !signed.has(path)),
      refused: refused.length ? `${text(refused)}\n  Judged against ${base.slice(0, 12)}.` : "",
      closed: refused.filter(({ kind, commits }) => kind === "zone" && commits.includes(pending)).flatMap((one) => one.zones),
      warned: text(warned),
      noted: text(later),
    };
  }

  // What a refusal leaves unsaid about the story, "" for nothing.
  function aboutStory({ base, zones, closed }, story) {
    if (!closed.length) return "";
    if (!story) return "\n  The commit names no story; if the zone allows yours, name it with --story <id>.";
    const isNamed = ({ allow }) => allow.includes(story) || allow.includes(story.split("/")[0]);
    if (!closed.some((zone) => isNamed(zone) && !zones.admits(zone, story))) return "";
    return `\n  ${asWord(escapeText(story))} counts once it is on ${base.slice(0, 12)}, and while it is not done there: a new story has to land first.`;
  }

  // What this commit takes back: a change of protected paths that this side made and
  // no remote's default has yet. The rule passes it, since nothing differs from the
  // base any more, so whoever made the change is told of only here. In words, "" for
  // nothing.
  function undoing({ base, zones, returned }, story) {
    const isBarred = ({ zones: over, isFence }) => isFence || !over.every((zone) => zones.admits(zone, story));
    const barred = parents.length ? returned.filter(isBarred).map(({ path }) => path) : [];
    if (!barred.length) return "";
    const [from] = parents, forks = said(read(["merge-base", "--all", base, from], { no: 1 })).split("\n").filter(Boolean);
    const paths = barred.filter((path) => forks.every((fork) => history.tree(fork).get(path) !== history.tree(from).get(path)));
    if (!paths.length) return "";
    // By stdin, as bytes: a name need not be UTF-8. One with a line feed cannot go there.
    const names = paths.filter((path) => !path.includes("\n")).slice(0, 500);
    const ids = names.length ? said(read(["--literal-pathspecs", "rev-list", "--stdin"], { input: Buffer.from([from, `^${base}`, "--", ...names, ""].join("\n"), "latin1") })).split("\n").filter(Boolean) : [];
    const work = ids.length ? `, without what was done in ${some(ids.map((id) => id.slice(0, 12)), 5).join(", ")}` : "";
    return `${indented(some(paths.map(pathAsWord)))}\n  made as ${base.slice(0, 12)} has ${paths.length > 1 ? "them" : "it"}${work}.`;
  }

  // A file of the base that is a folder now goes back as the file alone: with it
  // there, git finds no path for what the folder holds.
  function restorable(base, paths) {
    const files = paths.filter((path) => history.tree(base).has(path));
    const folders = files.filter((file) => paths.some((path) => path.startsWith(`${file}/`)));
    return { folders, list: paths.filter((path) => !folders.some((folder) => path.startsWith(`${folder}/`))) };
  }

  // The command that puts paths back, their names in a file of the git directory;
  // null when that file cannot be written.
  function restoring(base, kind, paths, flags) {
    const name = `waypost/${kind}-${base}`;
    try {
      const file = said(read(["rev-parse", "--path-format=absolute", "--git-path", name]));
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, Buffer.from(paths.map((path) => `${path}\0`).join(""), "latin1"));
    } catch { return null; }
    return `\n    git -C "$(git rev-parse --show-toplevel)" --literal-pathspecs restore --ignore-skip-worktree-bits --source=${base} ${flags} --pathspec-from-file="$(git rev-parse --path-format=absolute --git-path ${name})" --pathspec-file-nul`;
  }

  return {
    // The story this session has claimed, for a commit that names none, or a `note`
    // on why the claim is not to be named: it is on no story, on one a team works
    // on, which an ordinary commit may not name, or on one already done in the bases,
    // which opens no zone.
    claim(vault) {
      const claimed = claimedStory(vault), story = claimed && storyRef(claimed, { vault_path: vault });
      const left = (why) => ({ story: null, note: `this session still claims ${asWord(escapeText(claimed))}, which ${why}, so the commit names no story (waypost sessions --release)` });
      if (!claimed) return { story: null };
      if (!story) return left("is no story of the vault");
      const file = storyPathOf(story, vault), team = file && teamOf(vault, file);
      if (team) return left(`the team ${asWord(escapeText(team))} works on`);
      const path = file && repositoryPath(real(said(read(["rev-parse", "--show-toplevel"]))), file);
      const ids = path ? bases.map((base) => history.tree(base).get(Buffer.from(path).toString("latin1"))?.split(" ")[1]).filter(Boolean) : [];
      const isDone = (bytes) => String(parseFrontmatter(bytes.toString("utf8")).data?.status).toLowerCase() === "done";
      return ids.length > 0 && [...history.blobs(ids, isDone).values()].every(Boolean) ? left("is done") : { story };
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

    judge(message, story) {
      // The name is not read by anything; without one git would ask for the user's.
      const id = said(read(["-c", "user.name=waypost", "-c", "user.email=waypost", "commit-tree", tree, ...parents.flatMap((p) => ["-p", p]), "-F", "-"], { input: message }));
      const verdict = verdictOn(id, parents[0] ?? null, bases, id);
      return { ...verdict, about: aboutStory(verdict, story), undone: verdict.refused ? "" : undoing(verdict, story) };
    },

    // What to do about a refusal. A refused merge stays in progress, and `git merge
    // --abort` is not named: it would also reset what other sessions staged. For the
    // same reason a path that differs from the base in the index alone leaves the
    // merge without its file being touched. The paths go to git in a file, since a
    // shell would read a name as it likes, and the file is named by the base, so an
    // older refusal's command never puts newer paths back to an older base.
    waysOut({ base, paths }) {
      if (trial) return " The merge itself would stop here, stay in progress and say how to go on.";
      if (!mergeHead) return WAYS_OUT;
      const owner = "ask the owner to approve; for an ADR, commit the merge with plain git, and the owner signs an empty fence commit on top.";
      const before = history.tree(base), isMerged = (path) => parents.some((id) => history.tree(id).get(path) !== before.get(path));
      // A folder may hold what these commits changed and what they did not.
      const all = restorable(base, paths), list = all.list.filter(isMerged), loose = all.list.filter((path) => !isMerged(path));
      const ways = [];
      if (list.length) {
        const command = restoring(base, "restore-paths", list, "--staged --worktree");
        ways.push(command
          ? `To leave the paths these commits changed as they are there, run${command}\n  A path the merged branch added is removed; a change this side made of one goes too, and so does an edit not committed.`
            + " Merged back later, this undoes the change there as well."
            + all.folders.filter(isMerged).map((path) => `\n  ${pathAsWord(path)} is a folder now: whatever else is in it goes too, so move out what is yours first.`).join("")
          : "Put each path these commits changed back as it is there.");
      }
      if (loose.length) {
        const command = restoring(base, "unstage-paths", loose, "--staged");
        ways.push("A path changed only in this merge may be another session's (waypost who <path>). To take it out of the merge and leave the file as it is"
          + (command ? `, run${command}` : ", unstage it."));
      }
      if (!ways.length) return ` The merge is still in progress:\n  ${owner}`;
      return ` The merge is still in progress. ${ways.join("\n  ")}\n  Then finish it with waypost commit.\n  Or ${owner}`;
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
