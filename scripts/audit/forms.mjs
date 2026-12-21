// waypost audit closure — forms.mjs
// What a commit's trailers say, by form alone (scope ADR, §2 and §3). Trailers
// come as [key, value] pairs; keys compare without case.

const valuesOf = (trailers, key) => trailers.filter(([k]) => k.toLowerCase() === key).map(([, value]) => value);

// The one story a commit names, or null for none or several.
export function storyOf(trailers) {
  const stories = valuesOf(trailers, "waypost-story");
  return stories.length === 1 ? stories[0] : null;
}

// { kind: "approval" | "fence", base, repository }, or null when the trailers are
// neither: any other count or mix makes an ordinary commit. `idLength` is that of
// the repository's object ids.
export function ownerForm(trailers, idLength) {
  const approvals = valuesOf(trailers, "waypost-scope-approval").length;
  const fences = valuesOf(trailers, "waypost-scope-fence").length;
  const bases = valuesOf(trailers, "waypost-scope-base");
  const repositories = valuesOf(trailers, "waypost-scope-repository");
  if (approvals + fences !== 1 || bases.length !== 1 || repositories.length !== 1) return null;
  const [base] = bases, [repository] = repositories;
  if (base.length !== idLength || !/^[0-9a-f]+$/.test(base) || !isRepositoryId(repository)) return null;
  return { kind: approvals ? "approval" : "fence", base, repository };
}

export function isRepositoryId(id) {
  return typeof id === "string" && /^[1-9][0-9]{0,17}$/.test(id);
}
