"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Icon } from "./Icon";
import {
  HOLE_COLORS,
  SOURCE_TYPES,
  SOURCE_TYPE_LABELS,
  type HoleColor,
  type NoteStep,
  type SourceStep,
  type SourceType,
  type Step,
} from "@/lib/types";

/* ---------- talking to the server ---------- */

type Result<T> = { ok: true; result: T } | { ok: false; error: string; field?: string };

async function post<T>(body: unknown): Promise<Result<T>> {
  try {
    const res = await fetch("/api/actions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await res.json()) as Result<T>;
  } catch {
    return { ok: false, error: "Couldn't reach the server. Is it still running?" };
  }
}

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run<T>(body: unknown, after?: (result: T) => void): Promise<boolean> {
    setBusy(true);
    setError(null);
    const r = await post<T>(body);
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return false;
    }
    if (after) after(r.result);
    else router.refresh();
    return true;
  }
  return { run, busy, error, setError };
}

function val(form: HTMLFormElement, name: string): string {
  const el = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  return el ? el.value : "";
}

function Err({ error }: { error: string | null }) {
  return error ? (
    <p className="err" role="alert">
      {error}
    </p>
  ) : null;
}

/* ---------- hubs ---------- */

export function HubForm({
  hub,
  onDone,
  submitLabel,
}: {
  hub?: { id: string; name: string; tagline: string; intro: string };
  onDone?: () => void;
  submitLabel?: string;
}) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    const fields = { name: val(f, "name"), tagline: val(f, "tagline"), intro: val(f, "intro") };
    if (hub) {
      const ok = await run({ action: "updateHub", hubId: hub.id, hub: fields });
      if (ok) onDone?.();
    } else {
      await run<{ slug: string }>({ action: "createHub", hub: fields }, (created) =>
        router.push(`/${created.slug}?edit=1`),
      );
    }
  }
  return (
    <form className="form" onSubmit={submit}>
      <h3>{hub ? "Edit your hub" : "Start your hub"}</h3>
      <label>
        Your name
        <input name="name" defaultValue={hub?.name} required maxLength={80} placeholder="Derek Schwan" />
      </label>
      <label>
        One line about you <small>(optional)</small>
        <input name="tagline" defaultValue={hub?.tagline} maxLength={160} placeholder="What you work on, or what you can't stop reading about" />
      </label>
      <label>
        A welcome, in your own words <small>(optional)</small>
        <textarea
          name="intro"
          rows={3}
          defaultValue={hub?.intro}
          maxLength={1200}
          placeholder="Tell a visitor where to start and what they'll find here."
        />
      </label>
      <Err error={error} />
      <div className="actions">
        <button className="btn voice" disabled={busy}>
          {busy ? "Saving…" : submitLabel ?? (hub ? "Save" : "Create my hub")}
        </button>
        {onDone && (
          <button type="button" className="btn ghost" onClick={onDone}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

export function HubEditor({ hub }: { hub: { id: string; name: string; tagline: string; intro: string } }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button className="btn small" onClick={() => setOpen(true)}>
        <Icon name="pencil" size={13} /> Edit name and welcome
      </button>
    );
  return <HubForm hub={hub} onDone={() => setOpen(false)} />;
}

/* ---------- rabbit holes ---------- */

export function NewHole({
  hubId,
  hubSlug,
  parent,
  startOpen,
}: {
  hubId: string;
  hubSlug: string;
  /** Create the new rabbit hole inside this one. */
  parent?: { id: string; title: string };
  /** Start with the form showing, for a hub that has no rabbit holes yet. */
  startOpen?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(Boolean(startOpen));
  const { run, busy, error } = useAction();
  if (!open)
    return (
      <button className="door add" id={parent ? undefined : "new-hole"} onClick={() => setOpen(true)}>
        <span className="label" style={{ color: "var(--voice-ink)" }}>
          <Icon name="plus" size={14} /> {parent ? "Add a rabbit hole inside this one" : "New rabbit hole"}
        </span>
        <span className="muted">
          {parent
            ? `A narrower question within “${parent.title}”, with its own sources.`
            : "A question you keep coming back to, and the sources that answer it."}
        </span>
      </button>
    );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    await run<{ slug: string }>(
      {
        action: "createHole",
        hubId,
        hole: { title: val(f, "title"), question: val(f, "question"), parentId: parent?.id ?? null },
      },
      (hole) => router.push(`/${hubSlug}/${hole.slug}?edit=1`),
    );
  }
  return (
    <form className="form" onSubmit={submit} id={parent ? undefined : "new-hole"}>
      <h3>{parent ? `New rabbit hole inside “${parent.title}”` : "New rabbit hole"}</h3>
      <label>
        Title
        <input name="title" required maxLength={160} placeholder="Shooting with window light" autoFocus />
      </label>
      <label>
        The question it follows <small>(shown on its door)</small>
        <input name="question" maxLength={240} placeholder="Why does a window flatter a face?" />
      </label>
      <Err error={error} />
      <div className="actions">
        <button className="btn voice" disabled={busy}>
          {busy ? "Creating…" : "Create and add sources"}
        </button>
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function HoleOrderTools({
  holeId,
  index,
  count,
  topLevel = true,
}: {
  holeId: string;
  index: number;
  count: number;
  /** Only the first rabbit hole on the hub itself is shown as Start here. */
  topLevel?: boolean;
}) {
  const { run, busy, error } = useAction();
  return (
    <div className="tools">
      <button className="btn small ghost" disabled={busy || index === 0} onClick={() => run({ action: "moveHole", holeId, to: index - 1 })}>
        <Icon name="arrowLeft" size={13} /> Earlier
      </button>
      <button
        className="btn small ghost"
        disabled={busy || index === count - 1}
        onClick={() => run({ action: "moveHole", holeId, to: index + 1 })}
      >
        Later <Icon name="arrowRight" size={13} />
      </button>
      {index === 0 && topLevel && <span className="mono muted" style={{ alignSelf: "center" }}>Shown as Start here</span>}
      {error && <span className="err">{error}</span>}
    </div>
  );
}

export function HoleSettings({
  hole,
  hubSlug,
  backHref,
  hasInside = false,
}: {
  hole: { id: string; title: string; question: string; color: HoleColor };
  hubSlug: string;
  /** Where to go after deleting: the rabbit hole above, or the hub. */
  backHref?: string;
  hasInside?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { run, busy, error } = useAction();
  if (!open)
    return (
      <button className="btn small" onClick={() => setOpen(true)}>
        <Icon name="pencil" size={13} /> Edit title and question
      </button>
    );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    const ok = await run({
      action: "updateHole",
      holeId: hole.id,
      hole: { title: val(f, "title"), question: val(f, "question"), color: val(f, "color") },
    });
    if (ok) setOpen(false);
  }
  async function remove() {
    if (hasInside) {
      window.alert("Remove or empty the rabbit holes inside this one first.");
      return;
    }
    if (!window.confirm(`Delete “${hole.title}” and everything in it? This can't be undone.`)) return;
    await run({ action: "deleteHole", holeId: hole.id }, () => router.push(backHref ?? `/${hubSlug}?edit=1`));
  }
  return (
    <form className="form" onSubmit={submit} style={{ marginTop: 16 }}>
      <div className="grid2">
        <label>
          Title
          <input name="title" defaultValue={hole.title} required maxLength={160} />
        </label>
        <label>
          Color
          <select name="color" defaultValue={hole.color}>
            {HOLE_COLORS.map((c) => (
              <option key={c} value={c}>
                {c[0]!.toUpperCase() + c.slice(1)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        The question it follows
        <input name="question" defaultValue={hole.question} maxLength={240} />
      </label>
      <Err error={error} />
      <div className="actions">
        <button className="btn voice" disabled={busy}>
          Save
        </button>
        <button type="button" className="btn ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button type="button" className="btn ghost danger" style={{ marginLeft: "auto" }} onClick={remove} disabled={busy}>
          <Icon name="trash" size={13} /> Delete rabbit hole
        </button>
      </div>
    </form>
  );
}

/* ---------- steps ---------- */

function SourceForm({
  initial,
  onSubmit,
  onCancel,
  busy,
  error,
  submitLabel,
}: {
  initial?: SourceStep;
  onSubmit: (step: Record<string, string>) => void;
  onCancel: () => void;
  busy: boolean;
  error: string | null;
  submitLabel: string;
}) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    const fields = ["type", "quote", "title", "who", "where", "locator", "date", "url", "contextBefore", "contextAfter"];
    const step: Record<string, string> = { kind: "source" };
    for (const k of fields) step[k] = val(f, k);
    onSubmit(step);
  }
  const hasMore = Boolean(
    initial?.contextBefore || initial?.contextAfter || initial?.where || initial?.locator || (initial && initial.type !== "other"),
  );
  return (
    <form className="form" onSubmit={submit}>
      <h3>{initial ? "Edit source" : "Add a source"}</h3>
      <label>
        The exact words
        <small>Paste them from the original. They're shown exactly as you paste them.</small>
        <textarea className="reading" name="quote" rows={4} required defaultValue={initial?.quote} maxLength={4000} autoFocus />
      </label>
      <div className="grid2">
        <label>
          Who said or wrote it
          <input name="who" defaultValue={initial?.who} maxLength={200} placeholder="Dwight D. Eisenhower" />
        </label>
        <label>
          When <small>(optional)</small>
          <input name="date" defaultValue={initial?.date} maxLength={40} placeholder="1961, March 1961 or 17 Jan 1961" />
        </label>
      </div>
      <div className="grid2">
        <label>
          Title <small>(optional)</small>
          <input name="title" defaultValue={initial?.title} maxLength={160} placeholder="Farewell Address" />
        </label>
        <label>
          Link to the original <small>(optional)</small>
          <input name="url" type="url" defaultValue={initial?.url} maxLength={2000} placeholder="https://" />
        </label>
      </div>
      <p className="hint">Only the words and one of who, title or link are needed. Everything else can wait.</p>
      <details open={hasMore}>
        <summary className="hint" style={{ cursor: "pointer" }}>
          More details: kind of source, where it appeared, page or time, and the words around it
        </summary>
        <div className="grid3" style={{ marginTop: 10 }}>
          <label>
            Kind
            <select name="type" defaultValue={initial?.type ?? "other"}>
              {SOURCE_TYPES.map((t: SourceType) => (
                <option key={t} value={t}>
                  {t === "other" ? "Not sure / other" : SOURCE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Where it appeared
            <input name="where" defaultValue={initial?.where} maxLength={200} placeholder="New York Times" />
          </label>
          <label>
            Page, time or section
            <input name="locator" defaultValue={initial?.locator} maxLength={200} placeholder="p. 112 · 04:12 · ¶ 7" />
          </label>
        </div>
        <div className="grid2" style={{ marginTop: 10 }}>
          <label>
            Just before
            <textarea name="contextBefore" rows={3} defaultValue={initial?.contextBefore} maxLength={4000} />
          </label>
          <label>
            Just after
            <textarea name="contextAfter" rows={3} defaultValue={initial?.contextAfter} maxLength={4000} />
          </label>
        </div>
      </details>
      <Err error={error} />
      <div className="actions">
        <button className="btn voice" disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </button>
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function NoteForm({
  initial,
  onSubmit,
  onCancel,
  busy,
  error,
  submitLabel,
  ownerName,
}: {
  initial?: NoteStep;
  onSubmit: (step: Record<string, string>) => void;
  onCancel: () => void;
  busy: boolean;
  error: string | null;
  submitLabel: string;
  ownerName: string;
}) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    onSubmit({ kind: "note", text: val(e.currentTarget, "text") });
  }
  return (
    <form className="form" onSubmit={submit}>
      <h3>{initial ? "Edit note" : "Add a note"}</h3>
      <label>
        Your note
        <small>Readers see it in your voice, signed {ownerName}, right here in the path.</small>
        <textarea name="text" rows={4} required defaultValue={initial?.text} maxLength={4000} autoFocus />
      </label>
      <Err error={error} />
      <div className="actions">
        <button className="btn voice" disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </button>
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** The "+ add here" point between two steps. */
export function InsertPoint({
  holeId,
  index,
  ownerName,
  label,
}: {
  holeId: string;
  index: number;
  ownerName: string;
  label?: string;
}) {
  const [mode, setMode] = useState<"closed" | "source" | "note">("closed");
  const { run, busy, error, setError } = useAction();
  const close = () => {
    setMode("closed");
    setError(null);
  };
  async function add(step: Record<string, string>) {
    const ok = await run({ action: "addStep", holeId, step, index });
    if (ok) close();
  }
  let body: ReactNode;
  if (mode === "source")
    body = <SourceForm onSubmit={add} onCancel={close} busy={busy} error={error} submitLabel="Add source here" />;
  else if (mode === "note")
    body = (
      <NoteForm onSubmit={add} onCancel={close} busy={busy} error={error} submitLabel="Add note here" ownerName={ownerName} />
    );
  else
    body = (
      <div className="insert-row">
        <button className="btn small" onClick={() => setMode("source")}>
          <Icon name="plus" size={13} /> Source
        </button>
        <button className="btn small" style={{ color: "var(--voice-ink)" }} onClick={() => setMode("note")}>
          <Icon name="plus" size={13} /> Note
        </button>
        {label && <span className="mono muted">{label}</span>}
      </div>
    );
  return (
    <li className="insert">
      <span />
      <div>{body}</div>
    </li>
  );
}

/** Move, edit and delete controls under a step, with its edit form. */
export function StepTools({
  holeId,
  step,
  index,
  count,
  ownerName,
}: {
  holeId: string;
  step: Step;
  index: number;
  count: number;
  ownerName: string;
}) {
  const [editing, setEditing] = useState(false);
  const { run, busy, error, setError } = useAction();
  async function save(next: Record<string, string>) {
    const ok = await run({ action: "updateStep", holeId, stepId: step.id, step: next });
    if (ok) setEditing(false);
  }
  async function remove() {
    const what = step.kind === "note" ? "this note" : "this source";
    if (!window.confirm(`Remove ${what} from the path?`)) return;
    await run({ action: "deleteStep", holeId, stepId: step.id });
  }
  if (editing) {
    const cancel = () => {
      setEditing(false);
      setError(null);
    };
    return (
      <div style={{ marginTop: 10 }}>
        {step.kind === "source" ? (
          <SourceForm initial={step} onSubmit={save} onCancel={cancel} busy={busy} error={error} submitLabel="Save source" />
        ) : (
          <NoteForm initial={step} onSubmit={save} onCancel={cancel} busy={busy} error={error} submitLabel="Save note" ownerName={ownerName} />
        )}
      </div>
    );
  }
  return (
    <div className="tools">
      <button className="btn small ghost" disabled={busy || index === 0} onClick={() => run({ action: "moveStep", holeId, stepId: step.id, to: index - 1 })}>
        <Icon name="up" size={13} /> Up
      </button>
      <button
        className="btn small ghost"
        disabled={busy || index === count - 1}
        onClick={() => run({ action: "moveStep", holeId, stepId: step.id, to: index + 1 })}
      >
        <Icon name="down" size={13} /> Down
      </button>
      <button className="btn small ghost" onClick={() => setEditing(true)} disabled={busy}>
        <Icon name="pencil" size={13} /> Edit
      </button>
      <button className="btn small ghost danger" onClick={remove} disabled={busy}>
        <Icon name="trash" size={13} /> Remove
      </button>
      {error && <span className="err">{error}</span>}
    </div>
  );
}
