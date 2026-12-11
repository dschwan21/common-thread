import Link from "next/link";
import { Avatar, Brand } from "@/components/parts";
import { HubForm } from "@/components/edit";
import { holesOf } from "@/lib/ops";
import { loadStore } from "@/lib/store";
import { plural } from "@/lib/format";

export const dynamic = "force-dynamic";

function Explainer({ kind }: { kind: "hub" | "door" | "path" }) {
  // Small drawings that show the three ideas without words.
  if (kind === "hub")
    return (
      <svg viewBox="0 0 200 100" aria-hidden="true">
        <rect x="1" y="1" width="198" height="98" rx="8" fill="var(--bg)" stroke="var(--line)" />
        <circle cx="26" cy="26" r="11" fill="var(--voice)" />
        <rect x="44" y="18" width="70" height="8" rx="3" fill="var(--ink)" />
        <rect x="44" y="30" width="46" height="5" rx="2" fill="var(--line-2)" />
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <rect x={14 + i * 60} y="52" width="52" height="38" rx="5" fill="var(--surface)" stroke="var(--line-2)" />
            <rect x={14 + i * 60} y="52" width="52" height="4" rx="2" fill={["var(--c-indigo)", "var(--c-teal)", "var(--c-amber)"][i]} />
          </g>
        ))}
      </svg>
    );
  if (kind === "door")
    return (
      <svg viewBox="0 0 200 100" aria-hidden="true">
        <rect x="1" y="1" width="198" height="98" rx="8" fill="var(--bg)" stroke="var(--line)" />
        <rect x="30" y="14" width="140" height="74" rx="7" fill="var(--surface)" stroke="var(--c-teal)" strokeWidth="1.5" />
        <rect x="30" y="14" width="140" height="5" rx="2" fill="var(--c-teal)" />
        <rect x="44" y="30" width="90" height="8" rx="3" fill="var(--ink)" />
        <rect x="44" y="44" width="110" height="5" rx="2" fill="var(--line-2)" />
        {[0, 1, 2, 3, 4].map((i) =>
          i % 2 === 0 ? (
            <circle key={i} cx={50 + i * 16} cy="70" r="5" fill="var(--c-teal)" />
          ) : (
            <rect key={i} x={44 + i * 16} y="69" width="12" height="3" rx="1.5" fill="var(--voice)" />
          ),
        )}
      </svg>
    );
  return (
    <svg viewBox="0 0 200 100" aria-hidden="true">
      <rect x="1" y="1" width="198" height="98" rx="8" fill="var(--bg)" stroke="var(--line)" />
      <path d="M26 12v78" stroke="var(--line-2)" strokeWidth="2" />
      <circle cx="26" cy="22" r="7" fill="var(--c-teal)" />
      <rect x="42" y="12" width="140" height="22" rx="4" fill="var(--surface)" stroke="var(--line-2)" />
      <rect x="50" y="20" width="110" height="5" rx="2" fill="var(--line-2)" />
      <circle cx="26" cy="50" r="4" fill="var(--bg)" stroke="var(--voice)" strokeWidth="2.5" />
      <rect x="44" y="46" width="100" height="4" rx="2" fill="var(--voice)" />
      <rect x="44" y="54" width="70" height="4" rx="2" fill="var(--voice)" />
      <circle cx="26" cy="78" r="7" fill="var(--c-teal)" />
      <rect x="42" y="68" width="140" height="22" rx="4" fill="var(--surface)" stroke="var(--line-2)" />
      <rect x="50" y="76" width="96" height="5" rx="2" fill="var(--line-2)" />
    </svg>
  );
}

export default async function Home() {
  const store = await loadStore();
  const hubs = [...store.hubs].sort((a, b) => Number(a.example) - Number(b.example) || a.createdAt.localeCompare(b.createdAt));
  const example = hubs.find((h) => h.example);
  const own = hubs.filter((h) => !h.example);

  return (
    <>
      <header className="bar">
        <div className="wrap bar-in">
          <Brand />
        </div>
      </header>
      <main className="wrap">
        <section className="landing">
          <h1>Step inside someone’s head.</h1>
          <p className="lede">
            Common Thread gives you a hub: a home page for the things you know and keep digging into. Each rabbit hole
            on it is a path through real sources, with your notes between them, so anyone can follow how you got there.
          </p>
          <div className="cta">
            {example && (
              <Link className="btn primary lg" href={`/${example.slug}`}>
                See an example hub
              </Link>
            )}
            {own[0] ? (
              <Link className="btn lg" href={`/${own[0].slug}`}>
                Go to your hub
              </Link>
            ) : (
              <a className="btn lg" href="#start">
                Start your own
              </a>
            )}
          </div>
          <div className="explain">
            <div>
              <Explainer kind="hub" />
              <h2>Your hub</h2>
              <p>Who you are, a welcome in your words, and a door for every rabbit hole you’ve gone down.</p>
            </div>
            <div>
              <Explainer kind="door" />
              <h2>A rabbit hole</h2>
              <p>One question worth following. Its door shows the question and the path waiting behind it.</p>
            </div>
            <div>
              <Explainer kind="path" />
              <h2>A path to read</h2>
              <p>Sources in their own words, in the order you chose, with your notes in between. Every quote links back.</p>
            </div>
          </div>
        </section>

        {hubs.length > 0 && (
          <section className="section">
            <div className="section-h">
              <h2>Hubs on this computer</h2>
            </div>
            <div className="hub-list">
              {hubs.map((h) => {
                const holes = holesOf(store, h);
                return (
                  <Link key={h.id} className="hub-card" href={`/${h.slug}`}>
                    <Avatar name={h.name} />
                    <span>
                      <b>{h.name}</b>
                      <span>
                        {h.example ? "Example · " : ""}
                        {plural(holes.length, "rabbit hole")}
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <section className="section" id="start">
          <div className="narrow" style={{ padding: 0, maxWidth: 620, marginLeft: 0 }}>
            <HubForm />
          </div>
        </section>
      </main>
      <footer className="wrap foot">
        Common Thread never writes source text. Every quote is pasted by the person whose hub it is, and links to where
        it came from.
      </footer>
    </>
  );
}
