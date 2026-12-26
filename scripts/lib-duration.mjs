// The one reader of a span of time that a person or an agent types: `run
// --heavy --wait/--stall/--max-time`, `capacity --stall`, WAYPOST_HEAVY_WAIT and
// `sessions --older-than`. There were two, and `2h` was good for one and refused
// by the other. A number with no unit is refused, not guessed: harness timeouts
// are milliseconds, `sleep` counts seconds, and people mean minutes.
const UNIT_MS = { s: 1e3, m: 60e3, h: 3600e3, d: 86400e3 };
const PART = "(\\d+(?:\\.\\d+)?)\\s*(s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|d|days?)";
const SPAN = new RegExp(`^(?:${PART}\\s*)+$`, "i");

// Milliseconds, zero included (the caller knows whether zero means anything to
// it), or null for what is not a span.
export function parseDuration(spec) {
  const s = String(spec ?? "").trim();
  if (!SPAN.test(s)) return null;
  let ms = 0;
  for (const [, n, unit] of s.matchAll(new RegExp(PART, "gi"))) ms += Number(n) * UNIT_MS[unit[0].toLowerCase()];
  ms = Math.round(ms);
  return Number.isSafeInteger(ms) ? ms : null;
}

// Why a span was refused, with spellings that work. `least` is the caller's own
// floor in words, for a span that reads well and is too short.
export function badDuration(spec, least = "more than zero") {
  const s = String(spec ?? "").trim(), got = JSON.stringify(s);
  if (parseDuration(s) != null) return `${got} is too short (${least})`;
  if (/^\d+(\.\d+)?$/.test(s)) return `${got} has no unit (${s}s, ${s}m or ${s}h)`;
  return `${got} is not a span of time: write it like 90s, 30m, 2h, 1.5h, 1h30m or 1d`;
}
