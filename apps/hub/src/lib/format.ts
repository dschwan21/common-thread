const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "1961-01-17" -> "Jan 17, 1961"; "1961-01" -> "Jan 1961"; "1961" -> "1961". */
export function formatDate(d: string): string {
  if (!d) return "";
  const [y, m, day] = d.split("-");
  if (!m) return y ?? "";
  const mon = MONTHS[Number(m) - 1] ?? "";
  if (!day) return `${mon} ${y}`;
  return `${mon} ${Number(day)}, ${y}`;
}

/** An ISO timestamp as "Dec 11, 2026". */
export function formatDay(iso: string): string {
  return formatDate(iso.slice(0, 10));
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function possessive(name: string): string {
  return name.endsWith("s") ? `${name}’` : `${name}’s`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
