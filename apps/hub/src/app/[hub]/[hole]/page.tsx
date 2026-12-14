import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Avatar, Crumbs, Door, NoteVoice, SourceSheet, Updated, holeMeta } from "@/components/parts";
import { HoleOrderTools, HoleSettings, InsertPoint, NewHole, StepTools } from "@/components/edit";
import { TrailProgress } from "@/components/TrailProgress";
import { possessive } from "@/lib/format";
import { ancestorsOf, childrenOf, getHoleBySlug, getHubBySlug, holeStats, siblingsOf } from "@/lib/ops";
import { loadStore } from "@/lib/store";

export const dynamic = "force-dynamic";

type Props = { params: { hub: string; hole: string }; searchParams: { edit?: string } };

export async function generateMetadata({ params }: Props) {
  const store = await loadStore();
  const hub = getHubBySlug(store, params.hub);
  const hole = hub && getHoleBySlug(store, hub, params.hole);
  return { title: hole && hub ? `${hole.title} · ${possessive(hub.name)} hub` : "Common Thread" };
}

export default async function HolePage({ params, searchParams }: Props) {
  const store = await loadStore();
  const hub = getHubBySlug(store, params.hub);
  if (!hub) notFound();
  const hole = getHoleBySlug(store, hub, params.hole);
  if (!hole) notFound();
  const edit = searchParams.edit === "1";
  const q = edit ? "?edit=1" : "";
  const chain = ancestorsOf(store, hole);
  const parent = chain[chain.length - 1];
  const holes = siblingsOf(store, hole);
  const index = holes.findIndex((h) => h.id === hole.id);
  const children = childrenOf(store, hole);
  const insideOf = (h: typeof hole) => childrenOf(store, h).map((c) => c.title);
  const hasContent = (h: typeof hole) => h.steps.length > 0 || childrenOf(store, h).length > 0;
  const others = holes.filter((h) => h.id !== hole.id && hasContent(h));
  // The next door in the owner's order comes first, then the rest.
  const nextDoors = [...others.filter((h) => holes.indexOf(h) > index), ...others.filter((h) => holes.indexOf(h) < index)].slice(0, 3);
  const st = holeStats(hole);
  const upHref = parent ? `/${hub.slug}/${parent.slug}${q}` : `/${hub.slug}${q}`;
  const upName = parent ? parent.title : `${possessive(hub.name)} hub`;
  const editHref = `/${hub.slug}/${hole.slug}?edit=1`;
  let n = 0;

  return (
    <div className={`c-${hole.color}`}>
      <header className="trail">
        <div className="narrow trail-in">
          <Link className="back" href={upHref}>
            <Icon name="arrowLeft" />
            {!parent && <Avatar name={hub.name} size="sm" />}
            <span>{upName}</span>
          </Link>
          <span className="here">{hole.title}</span>
          {st.sources > 0 ? (
            <TrailProgress total={st.sources} />
          ) : children.length > 0 ? (
            <span className="pos mono">{children.length === 1 ? "1 rabbit hole" : `${children.length} rabbit holes`} inside</span>
          ) : null}
        </div>
      </header>
      {edit && (
        <div className="editing-bar">
          <div className="narrow">
            <span>Editing this rabbit hole. Add sources and notes anywhere on the path, or rabbit holes inside it.</span>
            <Link className="btn small primary" href={`/${hub.slug}/${hole.slug}`}>
              Done editing
            </Link>
          </div>
        </div>
      )}

      <main className="narrow">
        <header className="hole-head">
          <Crumbs hub={hub} chain={chain} edit={edit} />
          <span className="label">
            <i /> Rabbit hole {index + 1} of {holes.length}
            {parent ? ` inside ${parent.title}` : ""}
          </span>
          <h1>{hole.title}</h1>
          {hole.question && <p className="q">{hole.question}</p>}
          <div className="meta mono">
            {hole.steps.length > 0 && <span>{holeMeta(hole)}</span>}
            {children.length > 0 && <span>{children.length === 1 ? "1 rabbit hole" : `${children.length} rabbit holes`} inside</span>}
            {hole.steps.length > 0 && <span>About {st.minutes} min to read</span>}
            <Updated iso={hole.updatedAt} />
            {!edit && (
              <Link href={editHref} style={{ marginLeft: "auto" }}>
                Edit
              </Link>
            )}
          </div>
          {edit && (
            <HoleSettings
              hole={hole}
              hubSlug={hub.slug}
              backHref={parent ? `/${hub.slug}/${parent.slug}?edit=1` : `/${hub.slug}?edit=1`}
              hasInside={children.length > 0}
            />
          )}
        </header>

        {(children.length > 0 || edit) && (
          <section className="inside-section" aria-label="Rabbit holes inside this one">
            <div className="section-h">
              <h2>Rabbit holes inside</h2>
              {!edit && <span className="mono muted">Pick one to go deeper</span>}
            </div>
            <div className="doors">
              {children.map((h, i) =>
                edit ? (
                  <div key={h.id}>
                    <Door hub={hub} hole={h} index={i} inside={insideOf(h)} edit />
                    <HoleOrderTools holeId={h.id} index={i} count={children.length} topLevel={false} />
                  </div>
                ) : (
                  <Door key={h.id} hub={hub} hole={h} index={i} inside={insideOf(h)} />
                ),
              )}
              {edit && <NewHole hubId={hub.id} hubSlug={hub.slug} parent={{ id: hole.id, title: hole.title }} />}
            </div>
          </section>
        )}

        {hole.steps.length === 0 && children.length === 0 && !edit && (
          <div className="empty-path">
            This rabbit hole is empty so far. <Link href={editHref}>Add the first source</Link>
          </div>
        )}

        {(hole.steps.length > 0 || edit) && children.length > 0 && (
          <div className="section-h path-h">
            <h2>{edit ? "This rabbit hole’s own path" : "The path"}</h2>
            {!edit && <span className="mono muted">Sources on {hole.title} as a whole</span>}
          </div>
        )}

        {edit && hole.steps.length === 0 && (
          <div className="path-guide">
            <b>How a path works</b>
            <ol>
              <li>
                <b>Add a source:</b> paste the exact words from the original and say who said them.
              </li>
              <li>
                <b>Add a note:</b> say in your own words why it matters. Notes sit between sources, in your color.
              </li>
              <li>
                <b>Keep going</b> in the order you want someone to read them. You can add or move things anywhere later.
              </li>
            </ol>
            {children.length === 0 && (
              <p className="muted">
                Is this a big topic? Add rabbit holes inside it instead, like Tariffs and Rent control inside Econ policies.
              </p>
            )}
          </div>
        )}

        <ol className="path" aria-label="The path through this rabbit hole">
          {edit && (
            <InsertPoint
              holeId={hole.id}
              index={0}
              ownerName={hub.name}
              label={hole.steps.length ? "Add at the start" : "Start the path with a source or a note"}
            />
          )}
          {hole.steps.map((step, i) => {
            const isSource = step.kind === "source";
            if (isSource) n++;
            return (
              <li key={step.id} style={{ display: "contents" }}>
                <div
                  className={`step ${step.kind}`}
                  id={`step-${step.id}`}
                  {...(isSource ? { "data-source-n": n } : {})}
                >
                  {isSource ? <span className="bead">{n}</span> : <span className="bead" aria-hidden="true" />}
                  <div>
                    {step.kind === "source" ? (
                      <SourceSheet step={step} n={n} total={st.sources} />
                    ) : (
                      <NoteVoice hub={hub} step={step} />
                    )}
                    {edit && (
                      <StepTools holeId={hole.id} step={step} index={i} count={hole.steps.length} ownerName={hub.name} />
                    )}
                  </div>
                </div>
                {edit && (
                  <ol style={{ display: "contents" }}>
                    <InsertPoint holeId={hole.id} index={i + 1} ownerName={hub.name} />
                  </ol>
                )}
              </li>
            );
          })}
        </ol>

        {!edit && hole.steps.length === 0 && children.length > 0 && nextDoors.length === 0 && (
          <div className="end-back" style={{ margin: "0 0 60px" }}>
            <Link className="btn" href={upHref}>
              <Icon name="arrowLeft" /> Back to {upName}
            </Link>
          </div>
        )}

        {!edit && (hole.steps.length > 0 || (children.length > 0 && nextDoors.length > 0)) && (
          <section className="end">
            <div>
              <span className="label">{hole.steps.length ? "End of this rabbit hole" : "That’s everything here"}</span>
              <h2>Where to next</h2>
            </div>
            {nextDoors.length > 0 && (
              <div className="doors">
                {nextDoors.map((h) => (
                  <Door key={h.id} hub={hub} hole={h} inside={insideOf(h)} />
                ))}
              </div>
            )}
            <div className="end-back">
              <Link className="btn" href={upHref}>
                <Icon name="arrowLeft" /> Back to {upName}
              </Link>
              {parent && (
                <Link className="btn ghost" href={`/${hub.slug}`}>
                  {possessive(hub.name)} hub
                </Link>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
