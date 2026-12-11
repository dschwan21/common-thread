import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Avatar, Door, NoteVoice, SourceSheet, Updated, holeMeta } from "@/components/parts";
import { HoleSettings, InsertPoint, StepTools } from "@/components/edit";
import { TrailProgress } from "@/components/TrailProgress";
import { possessive } from "@/lib/format";
import { getHoleBySlug, getHubBySlug, holeStats, holesOf } from "@/lib/ops";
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
  const holes = holesOf(store, hub);
  const index = holes.findIndex((h) => h.id === hole.id);
  const others = holes.filter((h) => h.id !== hole.id && h.steps.length > 0);
  // The next door in the owner's order comes first, then the rest.
  const nextDoors = [...others.filter((h) => holes.indexOf(h) > index), ...others.filter((h) => holes.indexOf(h) < index)].slice(0, 3);
  const st = holeStats(hole);
  const hubHref = `/${hub.slug}${edit ? "?edit=1" : ""}`;
  let n = 0;

  return (
    <div className={`c-${hole.color}`}>
      <header className="trail">
        <div className="narrow trail-in">
          <Link className="back" href={hubHref}>
            <Icon name="arrowLeft" />
            <Avatar name={hub.name} size="sm" />
            <span>{possessive(hub.name)} hub</span>
          </Link>
          <span className="here">{hole.title}</span>
          <TrailProgress total={st.sources} />
        </div>
      </header>
      {edit && (
        <div className="editing-bar">
          <div className="narrow">
            <span>Editing this rabbit hole. Add sources and notes anywhere on the path.</span>
            <Link className="btn small primary" href={`/${hub.slug}/${hole.slug}`}>
              Done editing
            </Link>
          </div>
        </div>
      )}

      <main className="narrow">
        <header className="hole-head">
          <span className="label">
            <i /> Rabbit hole {index + 1} of {holes.length} · {possessive(hub.name)} hub
          </span>
          <h1>{hole.title}</h1>
          {hole.question && <p className="q">{hole.question}</p>}
          <div className="meta mono">
            <span>{holeMeta(hole)}</span>
            <span>About {st.minutes} min to read</span>
            <Updated iso={hole.updatedAt} />
            {!edit && (
              <Link href={`/${hub.slug}/${hole.slug}?edit=1`} style={{ marginLeft: "auto" }}>
                Edit
              </Link>
            )}
          </div>
          {edit && <HoleSettings hole={hole} hubSlug={hub.slug} />}
        </header>

        {hole.steps.length === 0 && !edit && (
          <div className="empty-path">
            This rabbit hole is empty so far.{" "}
            <Link href={`/${hub.slug}/${hole.slug}?edit=1`}>Add the first source</Link>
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

        {!edit && hole.steps.length > 0 && (
          <section className="end">
            <div>
              <span className="label">End of this rabbit hole</span>
              <h2>Where to next</h2>
            </div>
            {nextDoors.length > 0 && (
              <div className="doors">
                {nextDoors.map((h) => (
                  <Door key={h.id} hub={hub} hole={h} index={holes.indexOf(h)} />
                ))}
              </div>
            )}
            <div>
              <Link className="btn" href={`/${hub.slug}`}>
                <Icon name="arrowLeft" /> Back to {possessive(hub.name)} hub
              </Link>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
