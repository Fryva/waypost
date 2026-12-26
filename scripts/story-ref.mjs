// waypost — story-ref.mjs
// The story a person means. A reference is stable across harnesses and machines:
// <epic>/<stem>, derived from the vault-relative path, never an absolute path.
// storyRefOf (lib.mjs) understands every on-disk shape a story can take; this
// adds a BARE id or stem with no epic prefix, resolved against every story in the
// vault, so a typo fails here rather than becoming an unresolvable reference in
// the permanent record.
import { basename } from "node:path";
import { listVaultStoryFiles, storyRefOf } from "./lib.mjs";

export function storyRef(pathOrId, cfg) {
  if (!pathOrId) return null;
  const vault = cfg && cfg.vault_path;
  const raw = String(pathOrId);
  const direct = storyRefOf(raw, vault);
  if (direct) return direct;
  if (!vault) return null;
  for (const abs of listVaultStoryFiles(vault)) {
    const ref = storyRefOf(abs, vault);
    if (!ref) continue;
    const stem = ref.split("/")[1];
    if (ref === raw || stem === raw || basename(raw).replace(/\.md$/, "") === stem) return ref;
  }
  return null;
}
