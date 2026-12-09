import { SEED_IDS } from "@common-thread/fixtures";

export default function HomePage() {
  return (
    <main style={{ padding: "2rem", maxWidth: "56rem", margin: "0 auto" }}>
      <h1 style={{ fontSize: "2rem", fontWeight: 600 }}>Common Thread</h1>
      <p style={{ marginTop: "0.75rem", opacity: 0.85 }}>
        Primary-source research hubs, timelines, word-level comparisons, and
        guaranteed right of reply.
      </p>
      <p style={{ marginTop: "1rem", fontFamily: "var(--font-machine)", fontSize: "0.85rem" }}>
        Seeded hub ready: Housing policy ({SEED_IDS.hubs.housingPolicy})
      </p>
    </main>
  );
}
