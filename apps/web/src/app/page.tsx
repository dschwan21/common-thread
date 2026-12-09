import Link from "next/link";
import { SEED_IDS } from "@common-thread/fixtures";
import { Badge, Card, EntryKindIcon, SymbolKey, VoiceBlock } from "@common-thread/ui";

export default function HomePage() {
  const flagshipHubUrl = `/hubs/${SEED_IDS.hubs.housingPolicy}`;
  const childHubUrl = `/hubs/${SEED_IDS.hubs.municipalZoningReform}`;
  const flagshipThreadUrl = `/threads/${SEED_IDS.threads.rentPricingSoftware}`;
  const roadmapThreadUrl = `/threads/${SEED_IDS.threads.rentControlRoadmap}`;
  const compareUrl = `/compare?a=passage:${SEED_IDS.passages.calloway2021Quote}&b=passage:${SEED_IDS.passages.calloway2024Quote}`;
  const responseUrl = `/responses/${SEED_IDS.responses.elenaOnCalloway2024}`;
  const spaceUrl = `/spaces/civic-record`;

  return (
    <div
      style={{
        maxWidth: 1120,
        margin: "0 auto",
        padding: "44px 24px 72px",
        display: "grid",
        gap: 40,
      }}
    >
      {/* Editorial Hero */}
      <section style={{ display: "grid", gap: 18, maxWidth: 820 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <Badge variant="ink">Common Thread v1</Badge>
          <span className="ct-meta-line">
            Public-figure &amp; policy accountability · Primary sources first
          </span>
        </div>

        <h1 className="ct-hub-title" style={{ margin: 0 }}>
          The record is the product.
        </h1>

        <p
          style={{
            margin: 0,
            fontSize: "19px",
            lineHeight: 1.5,
            color: "var(--ink-muted)",
            maxWidth: 680,
          }}
        >
          Explore luminous radial research hubs, chronological timelines, word-level
          comparisons across years, multi-voice audio briefings, and guaranteed
          right of reply — without blending primary sources and commentary.
        </p>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 6 }}>
          <Link href={flagshipHubUrl} className="ct-btn ct-btn--primary ct-btn--lg ct-focusable">
            Explore Housing policy hub →
          </Link>
          <Link href={flagshipThreadUrl} className="ct-btn ct-btn--secondary ct-btn--lg ct-focusable">
            Read Rent-pricing software thread
          </Link>
          <Link href={compareUrl} className="ct-btn ct-btn--subtle ct-btn--lg ct-focusable">
            Compare 2021 vs. 2024 (3 yrs, 7 mos)
          </Link>
        </div>
      </section>

      {/* Three Voices Preview */}
      <section style={{ display: "grid", gap: 14 }}>
        <div className="ct-section-label">Three voices, never blended</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 16,
          }}
        >
          <VoiceBlock
            voice="source"
            quoteScale="preview"
            attribution="Sen. Calloway · Metro Radio"
            meta="Mar 14, 2021"
            headerExtra={<EntryKindIcon kind="interview" showLabel />}
          >
            “Landlords should not hide behind rent-pricing software to push rents
            above what local families can pay. I will support a clear ban on
            algorithmic rent coordination.”
          </VoiceBlock>

          <VoiceBlock
            voice="author"
            attribution="Maya Chen · civic-record"
            meta="Editorial framing"
          >
            Compare Senator Calloway&apos;s March 2021 radio pledge with his
            October 2024 forum remarks — 3 years and 7 months later — after
            industry lobbying intensified.
          </VoiceBlock>

          <VoiceBlock
            voice="machine"
            attribution="Studio pointer"
            meta="Grounded retrieval"
          >
            <div>
              <strong>2 matching passages</strong> in{" "}
              <em>Rent-pricing software</em> ·{" "}
              <Badge variant="match">These two may disagree</Badge>
            </div>
          </VoiceBlock>
        </div>
      </section>

      {/* Flagship Seeded Surfaces */}
      <section style={{ display: "grid", gap: 14 }}>
        <div className="ct-section-label">Featured Seeded Beat · civic-record</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
            gap: 16,
          }}
        >
          <Card style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Badge variant="subject" subjectToken="subject-red">
                Sen. Calloway
              </Badge>
              <Badge variant="subject" subjectToken="subject-gold">
                Rent control
              </Badge>
            </div>
            <h2 className="ct-card-title" style={{ margin: 0 }}>
              Housing policy Hub Graph
            </h2>
            <p style={{ margin: 0, fontSize: "14px", color: "var(--ink-muted)" }}>
              4 subjects, multi-subject thread curves, dotted compare links, and
              the nested{" "}
              <Link href={childHubUrl} style={{ textDecoration: "underline" }}>
                Municipal Zoning Reform
              </Link>{" "}
              sub-hub portal.
            </p>
            <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
              <Link href={flagshipHubUrl} className="ct-btn ct-btn--primary ct-btn--sm ct-focusable">
                Open Graph
              </Link>
              <Link href={spaceUrl} className="ct-btn ct-btn--ghost ct-btn--sm ct-focusable">
                civic-record profile
              </Link>
            </div>
          </Card>

          <Card style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Badge variant="removed">2021 pledge</Badge>
              <Badge variant="added">2024 reversal</Badge>
            </div>
            <h2 className="ct-card-title" style={{ margin: 0 }}>
              Word-Level Comparison
            </h2>
            <p style={{ margin: 0, fontSize: "14px", color: "var(--ink-muted)" }}>
              Side-by-side LCS word diff showing exactly what shifted over{" "}
              <strong>3 yrs, 7 mos</strong>, with full immutable source links on
              both sides.
            </p>
            <div style={{ marginTop: 4 }}>
              <Link href={compareUrl} className="ct-btn ct-btn--primary ct-btn--sm ct-focusable">
                Open Compare view
              </Link>
            </div>
          </Card>

          <Card style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Badge variant="voice">Guaranteed right of reply</Badge>
            </div>
            <h2 className="ct-card-title" style={{ margin: 0 }}>
              Response + Author&apos;s Reply Flag
            </h2>
            <p style={{ margin: 0, fontSize: "14px", color: "var(--ink-muted)" }}>
              Elena Vance&apos;s source-backed response anchored to an immutable
              snapshot, paired with Maya Chen&apos;s non-hideable Author&apos;s
              reply flag beside the anchor.
            </p>
            <div style={{ marginTop: 4 }}>
              <Link href={responseUrl} className="ct-btn ct-btn--primary ct-btn--sm ct-focusable">
                Open Response
              </Link>
            </div>
          </Card>

          <Card style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Badge variant="neutral">3-Phase Roadmap</Badge>
            </div>
            <h2 className="ct-card-title" style={{ margin: 0 }}>
              Understanding Rent Control: A Primary-Source Roadmap
            </h2>
            <p style={{ margin: 0, fontSize: "14px", color: "var(--ink-muted)" }}>
              Structured curriculum thread using Phase sections (Foundations,
              Empirical Evidence, Policy Tradeoffs) in Reader, Line, and Sources
              views.
            </p>
            <div style={{ marginTop: 4 }}>
              <Link href={roadmapThreadUrl} className="ct-btn ct-btn--primary ct-btn--sm ct-focusable">
                Open Roadmap
              </Link>
            </div>
          </Card>
        </div>
      </section>

      {/* Plain-language visual grammar key */}
      <Card padding="md">
        <SymbolKey variant="entry-kinds" compact />
      </Card>
    </div>
  );
}
