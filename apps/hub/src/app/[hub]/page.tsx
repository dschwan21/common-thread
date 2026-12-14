import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Avatar, Beads, Brand, Door, holeMeta } from "@/components/parts";
import { HoleOrderTools, HubEditor, NewHole } from "@/components/edit";
import { plural, possessive } from "@/lib/format";
import { allHolesOf, ancestorsOf, childrenOf, getHubBySlug, holeStats, holesOf } from "@/lib/ops";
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

function StartHere({ hub, hole, inside }: { hub: Hub; hole: Hole; inside: Hole[] }) {
  const preview = hole.steps.slice(0, inside.length ? 2 : 4);
  let n = 0;
  return (
    <Link className={`start c-${hole.color}`} href={`/${hub.slug}/${hole.slug}`}>
      <div className="start-l">
        <span className="label">Start here · Rabbit hole 1</span>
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
                <span className="s">{[s.who !== s.title ? s.who : "", s.date.slice(0, 4)].filter(Boolean).join(" · ")}</span>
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
  const start = !edit ? holes.find((h) => h.steps.length > 0 || insideOf(h).length > 0) : undefined;
  const rest = start ? holes.filter((h) => h.id !== start.id) : holes;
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
              <div style={{ marginTop: 14 }}>
                <HubEditor hub={hub} />
              </div>
            )}
          </div>
          {hub.intro && <p className="intro">{hub.intro}</p>}
        </section>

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

        {start && <StartHere hub={hub} hole={start} inside={insideOf(start)} />}

        {(edit || rest.length > 0 || !start) && (
        <section className="section" style={{ borderTop: start ? undefined : 0 }}>
          <div className="section-h">
            <h2>{start ? "More rabbit holes" : "Rabbit holes"}</h2>
            {!edit && holes.length === 0 && (
              <Link className="btn small" href={`/${hub.slug}?edit=1`}>
                <Icon name="plus" size={13} /> Add your first
              </Link>
            )}
          </div>
          <div className="doors">
            {rest.map((h) => {
              const index = holes.indexOf(h);
              return edit ? (
                <div key={h.id}>
                  <Door hub={hub} hole={h} index={index} inside={insideOf(h).map((c) => c.title)} edit />
                  <HoleOrderTools holeId={h.id} index={index} count={holes.length} />
                </div>
              ) : (
                <Door key={h.id} hub={hub} hole={h} index={index} inside={insideOf(h).map((c) => c.title)} />
              );
            })}
            {edit && <NewHole hubId={hub.id} hubSlug={hub.slug} />}
            {!edit && rest.length === 0 && !start && (
              <p className="muted">Nothing here yet. Choose Edit to open your first rabbit hole.</p>
            )}
          </div>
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
      <footer className="wrap foot">
        Every quote on this hub was pasted by {hub.name} from the original and links back to it. Common Thread never
        writes source text.
      </footer>
    </>
  );
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return flat.slice(0, flat.lastIndexOf(" ", max)).replace(/[,;:.]$/, "") + "…";
}
