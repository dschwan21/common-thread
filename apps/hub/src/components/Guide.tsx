import Link from "next/link";
import { Icon } from "./Icon";
import type { SetupProgress } from "@/lib/ops";
import type { Hub } from "@/lib/types";

/**
 * The getting-started card on a new hub. It shows what's done, and the next
 * step has a button that takes you to the place to do it.
 */
export function Guide({ hub, progress, edit }: { hub: Hub; progress: SetupProgress; edit: boolean }) {
  const holeEdit = progress.target ? `/${hub.slug}/${progress.target.slug}?edit=1` : `/${hub.slug}?edit=1#new-hole`;
  const steps = [
    {
      done: progress.hasHole,
      title: "Open your first rabbit hole",
      text: "Give it a title and the question it follows, like “Does rent control help renters?” A rabbit hole can hold more rabbit holes, like Tariffs inside Econ policies.",
      href: edit ? "#new-hole" : `/${hub.slug}?edit=1#new-hole`,
      action: "New rabbit hole",
    },
    {
      done: progress.hasSource,
      title: "Add a source",
      text: "Paste the exact words from the original and say who said them. A title, date and link help, but can wait.",
      href: holeEdit,
      action: progress.target ? `Add to ${progress.target.title}` : "Add a source",
    },
    {
      done: progress.hasNote,
      title: "Add a note between sources",
      text: "Say in your own words why the source matters or what to notice. Notes sit between the quotes, in your color.",
      href: holeEdit,
      action: "Add a note",
    },
    {
      done: progress.hasWelcome,
      optional: true,
      title: "Say who you are",
      text: "One line about you and a short welcome at the top of your hub, so a visitor knows whose head they’re in.",
      href: edit ? "#hub-editor" : `/${hub.slug}?edit=1`,
      action: "Edit name and welcome",
    },
  ];
  const next = steps.findIndex((s) => !s.done && !s.optional);
  const doneCount = steps.filter((s) => s.done && !s.optional).length;
  return (
    <section className="guide" aria-label="Set up your hub">
      <div className="guide-h">
        <div>
          <span className="label">Set up your hub · {doneCount} of 3 done</span>
          <h2>Three steps to a hub someone else can read</h2>
        </div>
        {progress.hasSource && (
          <Link className="btn small ghost" href={`/${hub.slug}`}>
            See it as a visitor
          </Link>
        )}
      </div>
      <ol className="guide-steps">
        {steps.map((s, i) => (
          <li key={s.title} className={s.done ? "done" : i === next ? "next" : ""}>
            <span className="tick" aria-hidden="true">
              {s.done ? <Icon name="check" size={13} /> : s.optional ? "·" : i + 1}
            </span>
            <div>
              <b>
                {s.title}
                {s.optional && <span className="muted"> (optional)</span>}
              </b>
              {!s.done && <p>{s.text}</p>}
            </div>
            {!s.done && (i === next || s.optional) && (
              <Link className={`btn small ${i === next ? "voice" : "ghost"}`} href={s.href}>
                {s.action}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
