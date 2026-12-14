import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Avatar, Beads, Brand, Door, holeMeta } from "@/components/parts";
import { HoleOrderTools, HubEditor, NewHole } from "@/components/edit";
import { plural, possessive } from "@/lib/format";
import { allHolesOf, ancestorsOf, childrenOf, firstReadable, getHubBySlug, holeStats, holesOf, setupProgress } from "@/lib/ops";
import { Guide } from "@/components/Guide";
import { searchHub } from "@/lib/search";
import { loadStore } from "@/lib/store";
import type { Hole, Hub, SourceStep } from "@/lib/types";

export const dynamic = "force-dynamic";

type Props = { params: { hub: string }; searchParams: { q?: string; edit?: string } };

export async function generateMetadata({ params }: Props) {
  const store = await loadStore();
  const hub = getHubBySlug(store, params.hub);
  return { title: hub ? `${possessive(hub.name)} hub · Common Thread` : "Common Thread" };
}

function StartHere({ hub, hole, inside, within }: { hub: Hub; hole: Hole; inside: Hole[]; within: Hole[] }) {
  const preview = hole.steps.slice(0, inside.length ? 2 : 4);
  let n = 0;
  return (
    <Link className={`start c-${hole.color}`} href={`/${hub.slug}/${hole.slug}`}>
      <div className="start-l">
        <span className="label">
          Start here{within.length ? ` · inside ${within.map((h) => h.title).join(" › ")}` : ""}
        </span>
        <h2>{hole.title}</h2>
        {hole.question && <p className="q">{hole.question}</p>}
        {hole.steps.length > 0 && <Beads hole={hole} />}
        <span className="go">
          Begin <Icon name="arrowRight" />
        </span>
      </div>
      <div className="start-r">
        {inside.length > 0 && (
          <>
            <span className="label">Rabbit holes inside</span>
            {inside.slice(0, 4).map((c) => (
              <div className={`preview-step inner c-${c.color}`} key={c.id}>
                <span className="dot" />
                <span className="t">{c.title}</span>
              </div>
            ))}
            {inside.length > 4 && <span className="preview-more">and {inside.length - 4} more</span>}
          </>
        )}
        {preview.length > 0 && <span className="label">The path</span>}
        {preview.map((s) => {
          if (s.kind === "source") n++;
          return s.kind === "source" ? (
            <div className="preview-step" key={s.id}>
              <span className="n">{n}</span>
              <span>
                <span className="t">{s.title || s.who || s.where}</span>
                <br />
                <span className="s">{[s.title ? s.who : "", s.date.slice(0, 4)].filter(Boolean).join(" · ")}</span>
              </span>
            </div>
          ) : (
            <div className="preview-step note" key={s.id}>
              <span className="nv">
                <i />
              </span>
              <span className="t">{s.text.length > 120 ? `${s.text.slice(0, 118).trimEnd()}…` : s.text}</span>
            </div>
          );
        })}
        {hole.steps.length > preview.length && (
          <span className="preview-more">and {hole.steps.length - preview.length} more steps · {holeMeta(hole)}</span>
        )}
      </div>
    </Link>
  );
}

type Block = { kind: "doors"; holes: Hole[] } | { kind: "room"; hole: Hole };

/**
 * Lay out the hub's rabbit holes in the owner's order. One that holds others
 * becomes a room with its own doors showing, so a category never hides what's
 * inside it behind one more click. The ones in between are grouped as doors.
 */
function blocks(holes: Hole[], insideOf: (h: Hole) => Hole[]): Block[] {
  const out: Block[] = [];
  for (const h of holes) {
    if (insideOf(h).length > 0) {
      out.push({ kind: "room", hole: h });
    } else {
      const last = out[out.length - 1];
      if (last && last.kind === "doors") last.holes.push(h);
      else out.push({ kind: "doors", holes: [h] });
    }
  }
  return out;
}

function Room({ hub, hole, inside, insideOf }: { hub: Hub; hole: Hole; inside: Hole[]; insideOf: (h: Hole) => Hole[] }) {
  return (
    <div className={`room c-${hole.color}`}>
      <div className="room-h">
        <Link href={`/${hub.slug}/${hole.slug}`}>
          <h3>{hole.title}</h3>
        </Link>
        {hole.question && <p className="q">{hole.question}</p>}
        <span className="mono muted">
          {plural(inside.length, "rabbit hole")} inside
          {hole.steps.length > 0 && (
            <>
              {" · "}
              <Link href={`/${hub.slug}/${hole.slug}`}>its own path: {holeMeta(hole)}</Link>
            </>
          )}
        </span>
      </div>
      <div className="doors">
        {inside.map((c) => (
          <Door key={c.id} hub={hub} hole={c} inside={insideOf(c).map((x) => x.title)} />
        ))}
      </div>
    </div>
  );
}

export default async function HubPage({ params, searchParams }: Props) {
  const store = await loadStore();
  const hub = getHubBySlug(store, params.hub);
  if (!hub) notFound();
  const edit = searchParams.edit === "1";
  const q = (searchParams.q ?? "").trim();
  const holes = holesOf(store, hub);
  const everyHole = allHolesOf(store, hub);
  const insideOf = (h: Hole) => childrenOf(store, h);
  const results = q ? searchHub(store, hub, q) : [];
  // Start here is the first thing there is to read, however deep it sits.
  const start = !edit ? firstReadable(store, hub) : undefined;
  const rest = holes.filter((h) => h.id !== start?.id);
  const progress = setupProgress(store, hub);
  const recent = everyHole
    .flatMap((h) => h.steps.filter((s): s is SourceStep => s.kind === "source").map((s) => ({ s, h })))
    .sort((a, b) => b.s.addedAt.localeCompare(a.s.addedAt))
    .slice(0, 5);
  const totalSources = everyHole.reduce((n, h) => n + holeStats(h).sources, 0);

  return (
    <>
      <header className="bar">
        <div className="wrap bar-in">
          <Brand />
          <div className="bar-sp">
            {edit ? (
              <Link className="btn small primary" href={`/${hub.slug}`}>
                Done editing
              </Link>
            ) : (
              <Link className="btn small ghost" href={`/${hub.slug}?edit=1`}>
                <Icon name="pencil" size={13} /> Edit
              </Link>
            )}
          </div>
        </div>
      </header>
      {edit && (
        <div className="editing-bar">
          <div className="wrap">
            <span>You’re editing this hub. Changes save as you make them.</span>
          </div>
        </div>
      )}
      <main className="wrap">
        <section className="hub-hero">
          <Avatar name={hub.name} size="lg" />
          <div className="who">
            {hub.example && (
              <span className="example-flag">
                Example hub · the sources are real and linked, the notes are {possessive(hub.name)} own
              </span>
            )}
            <h1>{hub.name}</h1>
            {hub.tagline && <p className="tagline">{hub.tagline}</p>}
            {edit && (
              <div style={{ marginTop: 14 }} id="hub-editor">
                <HubEditor hub={hub} />
              </div>
            )}
          </div>
          {hub.intro && <p className="intro">{hub.intro}</p>}
        </section>

        {!hub.example && !progress.done && (edit || !progress.hasSource) && (
          <Guide hub={hub} progress={progress} edit={edit} />
        )}

        {totalSources > 0 && (
        <div className="key">
          <span className="k">
            <i className="k-src" /> <span><b>Sources</b> in their own words</span>
          </span>
          <span className="k">
            <i className="k-note" /> <span><b>{possessive(hub.name)} notes</b> between them</span>
          </span>
          <span className="mono muted">
            {plural(everyHole.length, "rabbit hole")} · {plural(totalSources, "source")}
          </span>
          <form className="searchbox" role="search" action={`/${hub.slug}`}>
            <Icon name="search" />
            <input name="q" defaultValue={q} placeholder={`Search ${possessive(hub.name)} hub`} aria-label="Search this hub" />
          </form>
        </div>
        )}

        {q && (
          <section className="section" style={{ borderTop: 0, paddingBottom: 8 }} aria-label="Search results">
            <div className="section-h">
              <h2>
                {results.length ? `${results.length} ${results.length === 1 ? "place mentions" : "places mention"}` : "Nothing in this hub mentions"} “{q}”
              </h2>
              <Link className="btn small ghost" href={`/${hub.slug}`}>
                Clear search
              </Link>
            </div>
            <div className="results">
              {results.map((r, i) => {
                const href = `/${hub.slug}/${r.hole.slug}${r.step ? `#step-${r.step.id}` : ""}`;
                const kind = r.field === "note" ? "note" : r.field === "quote" ? "quote" : "";
                return (
                  <Link key={i} className={`result c-${r.hole.color}`} href={href}>
                    <span className="where mono">
                      <b>{[...ancestorsOf(store, r.hole), r.hole].map((h) => h.title).join(" › ")}</b>
                      <span>
                        {r.step
                          ? r.step.kind === "note"
                            ? `${possessive(hub.name)} note`
                            : [r.step.who, r.step.date.slice(0, 4)].filter(Boolean).join(" · ") || "Source"
                          : "Rabbit hole"}
                      </span>
                    </span>
                    <span className={`txt ${kind}`}>
                      {r.segments.map((s, j) => (s.hit ? <mark key={j}>{s.text}</mark> : <span key={j}>{s.text}</span>))}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {start && <StartHere hub={hub} hole={start} inside={insideOf(start)} within={ancestorsOf(store, start)} />}

        {edit && (
          <section className="section" style={{ borderTop: 0 }}>
            <div className="section-h">
              <h2>Rabbit holes</h2>
              {holes.length > 1 && (
                <span className="mono muted">Visitors start at the first one with something to read</span>
              )}
            </div>
            <div className="doors">
              {holes.map((h, index) => (
                <div key={h.id}>
                  <Door hub={hub} hole={h} index={index} inside={insideOf(h).map((c) => c.title)} edit />
                  <HoleOrderTools holeId={h.id} index={index} count={holes.length} topLevel={false} />
                </div>
              ))}
              <NewHole hubId={hub.id} hubSlug={hub.slug} startOpen={holes.length === 0} />
            </div>
          </section>
        )}

        {!edit && rest.length > 0 && (
          <section className="section" style={{ borderTop: start ? undefined : 0 }}>
            <div className="section-h">
              <h2>{start && !start.parentId ? "More rabbit holes" : "Rabbit holes"}</h2>
            </div>
            {blocks(rest, insideOf).map((block, bi) =>
              block.kind === "doors" ? (
                <div className="doors" key={bi}>
                  {block.holes.map((h) => (
                    <Door key={h.id} hub={hub} hole={h} inside={insideOf(h).map((c) => c.title)} />
                  ))}
                </div>
              ) : (
                <Room key={block.hole.id} hub={hub} hole={block.hole} inside={insideOf(block.hole)} insideOf={insideOf} />
              ),
            )}
          </section>
        )}

        {recent.length > 0 && !edit && (
          <section className="section">
            <div className="section-h">
              <h2>Recently added</h2>
            </div>
            <div className="recent">
              {recent.map(({ s, h }) => (
                <Link key={s.id} className={`c-${h.color}`} href={`/${hub.slug}/${h.slug}#step-${s.id}`}>
                  <span className="dot" />
                  <span className="t">“{clip(s.quote, 90)}”</span>
                  <span className="mono muted">
                    {[s.who, s.title].filter(Boolean).join(", ")} · {h.title}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
      {totalSources > 0 && (
        <footer className="wrap foot">
          Every quote on this hub was pasted by {hub.name} from the original. Common Thread never writes source text.
        </footer>
      )}
    </>
  );
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return flat.slice(0, flat.lastIndexOf(" ", max)).replace(/[,;:.]$/, "") + "…";
}
