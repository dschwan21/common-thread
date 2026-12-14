import Link from "next/link";
import { Icon } from "./Icon";
import { formatDate, formatDay, hostOf, initials, plural, possessive } from "@/lib/format";
import { holeStats } from "@/lib/ops";
import { SOURCE_TYPE_LABELS, type Hole, type Hub, type NoteStep, type SourceStep } from "@/lib/types";

export function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Common Thread, all hubs">
      <svg width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d="M5 21C5 5 23 5 23 21" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="5" cy="21" r="3" fill="currentColor" />
        <circle cx="23" cy="21" r="3" fill="currentColor" />
      </svg>
      <span>Common Thread</span>
    </Link>
  );
}

export function Avatar({ name, size }: { name: string; size?: "sm" | "lg" }) {
  return (
    <span className={`av${size ? ` ${size}` : ""}`} aria-hidden="true">
      {initials(name) || "?"}
    </span>
  );
}

/** A rabbit hole's path in miniature: sources are beads in its color, notes are short strokes in the owner's voice color. */
export function Beads({ hole, max = 18 }: { hole: Hole; max?: number }) {
  const steps = hole.steps.slice(0, max);
  if (!steps.length) return <div className="beads" aria-hidden="true"><span className="j" style={{ width: 60 }} /></div>;
  return (
    <div className="beads" aria-hidden="true">
      {steps.map((s, i) => (
        <span key={s.id} style={{ display: "contents" }}>
          {i > 0 && <span className="j" />}
          <span className={s.kind === "source" ? "b" : "v"} />
        </span>
      ))}
      {hole.steps.length > max && <span className="j" style={{ width: 16 }} />}
    </div>
  );
}

export function holeMeta(hole: Hole): string {
  const st = holeStats(hole);
  const parts = [plural(st.sources, "source")];
  if (st.notes) parts.push(plural(st.notes, "note"));
  if (st.years) parts.push(st.years[0] === st.years[1] ? st.years[0] : `${st.years[0]}–${st.years[1]}`);
  return parts.join(" · ");
}

export function Door({
  hub,
  hole,
  index,
  edit,
  inside = [],
}: {
  hub: Hub;
  hole: Hole;
  /** Position among its siblings; shown as a number only when given. */
  index?: number;
  edit?: boolean;
  /** Titles of the rabbit holes directly inside this one. */
  inside?: string[];
}) {
  const st = holeStats(hole);
  const empty = !hole.steps.length && !inside.length;
  return (
    <Link className={`door c-${hole.color}${empty ? " empty" : ""}`} href={`/${hub.slug}/${hole.slug}${edit ? "?edit=1" : ""}`}>
      <span className="label">
        <Icon name="door" size={14} /> {index === undefined ? "Rabbit hole" : `Rabbit hole ${index + 1}`}
      </span>
      <h3>{hole.title}</h3>
      {hole.question && <p className="q">{hole.question}</p>}
      {hole.steps.length > 0 && <Beads hole={hole} />}
      {inside.length > 0 && (
        <div className="inside">
          <span className="mono">{plural(inside.length, "rabbit hole")} inside</span>
          <span className="inside-list">
            {inside.slice(0, 4).map((t, i) => (
              <span key={i}>{t}</span>
            ))}
            {inside.length > 4 && <span>and {inside.length - 4} more</span>}
          </span>
        </div>
      )}
      <div className="meta mono">
        <span>{hole.steps.length ? holeMeta(hole) : inside.length ? "" : "Empty so far"}</span>
        {hole.steps.length > 0 && <span>{st.minutes} min</span>}
      </div>
    </Link>
  );
}

/** Links back up the chain: the hub, then each rabbit hole above this one. */
export function Crumbs({ hub, chain, edit }: { hub: Hub; chain: Hole[]; edit?: boolean }) {
  const q = edit ? "?edit=1" : "";
  return (
    <nav className="crumbs mono" aria-label="Where you are">
      <Link href={`/${hub.slug}${q}`}>{possessive(hub.name)} hub</Link>
      {chain.map((h) => (
        <span key={h.id} style={{ display: "contents" }}>
          <span className="sep" aria-hidden="true">
            ›
          </span>
          <Link href={`/${hub.slug}/${h.slug}${q}`}>{h.title}</Link>
        </span>
      ))}
    </nav>
  );
}

export function SourceSheet({ step, n, total }: { step: SourceStep; n: number; total: number }) {
  const hasContext = Boolean(step.contextBefore || step.contextAfter);
  const by = [step.who, step.where, step.locator].filter(Boolean).join(" · ");
  return (
    <article className="sheet">
      <div className="sheet-head">
        <span className="chip">
          <Icon name={step.type} size={14} />
          {SOURCE_TYPE_LABELS[step.type]}
        </span>
        {step.date && <span className="mono">{formatDate(step.date)}</span>}
        <span className="mono" style={{ marginLeft: "auto" }}>
          {`Source ${n} of ${total}`}
        </span>
      </div>
      <blockquote className="quote">{step.quote}</blockquote>
      <div className="cite">
        {step.title && <span className="ttl">{step.title}</span>}
        {by && <span className="by">{by}</span>}
      </div>
      {(hasContext || step.url) && (
        <div className="sheet-foot">
          {step.url && (
            <a className="btn small" href={step.url} target="_blank" rel="noopener noreferrer">
              Open original <Icon name="external" size={13} />
              <span className="muted mono" style={{ fontWeight: 400 }}>{hostOf(step.url)}</span>
            </a>
          )}
        </div>
      )}
      {hasContext && (
        <details className="ctx">
          <summary>Read it in context</summary>
          <p className="around">
            {step.contextBefore && <>{step.contextBefore} </>}
            <mark>{step.quote}</mark>
            {step.contextAfter && <> {step.contextAfter}</>}
          </p>
        </details>
      )}
    </article>
  );
}

export function NoteVoice({ hub, step }: { hub: Hub; step: NoteStep }) {
  return (
    <div className="voice">
      <div className="who">
        <Avatar name={hub.name} size="sm" />
        <span className="label" style={{ color: "var(--voice-ink)" }}>
          {possessive(hub.name)} note
        </span>
      </div>
      <p>{step.text}</p>
    </div>
  );
}

export function Updated({ iso }: { iso: string }) {
  return <span>Updated {formatDay(iso)}</span>;
}
