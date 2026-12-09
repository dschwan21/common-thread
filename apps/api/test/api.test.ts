import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SEED_IDS } from "@common-thread/fixtures";
import { buildServer } from "../src/index.js";

async function loginAs(
  app: Awaited<ReturnType<typeof buildServer>>["app"],
  handle: string
): Promise<string> {
  const res = await app.inject({
    method: "POST",
    url: "/v1/auth/dev-login",
    payload: { handle },
  });
  expect(res.statusCode).toBe(200);
  const body = res.json() as { token: string };
  return body.token;
}

describe("@common-thread/api — Full /v1 Contract & Security Suite", () => {
  const openApps: Array<Awaited<ReturnType<typeof buildServer>>["app"]> = [];

  async function createTestApp() {
    const built = await buildServer();
    openApps.push(built.app);
    return built;
  }

  afterEach(async () => {
    while (openApps.length > 0) {
      const a = openApps.pop();
      if (a) await a.close();
    }
  });

  it("handles magic-link, dev-login aliases, HTTP-only cookie, /v1/me, and logout", async () => {
    const { app } = await createTestApp();

    // Magic link + callback
    const ml = await app.inject({
      method: "POST",
      url: "/v1/auth/magic-link",
      payload: { email: "maya@civicrecord.org" },
    });
    expect(ml.statusCode).toBe(200);
    const { dev_token } = ml.json() as { dev_token: string };
    expect(dev_token).toBeTruthy();

    const cb = await app.inject({
      method: "POST",
      url: "/v1/auth/callback",
      payload: { token: dev_token },
    });
    expect(cb.statusCode).toBe(200);
    expect(cb.headers["set-cookie"]).toBeDefined();
    const { token } = cb.json() as { token: string; user: { handle: string } };
    expect(cb.json().user.handle).toBe("mayachen");

    // GET /v1/me works with Bearer token
    const me = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe("maya@civicrecord.org");

    // Logout invalidates token
    await app.inject({
      method: "POST",
      url: "/v1/auth/logout",
      headers: { authorization: `Bearer ${token}` },
    });
    const meAfter = await app.inject({
      method: "GET",
      url: "/v1/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(meAfter.statusCode).toBe(401);

    // Friendly dev-login aliases
    for (const [alias, expected] of [
      ["maya", "mayachen"],
      ["elena", "elenavance"],
      ["sam", "samrivera"],
      ["contributor", "jordanpatel"],
      ["reader", "samrivera"],
    ]) {
      const res = await app.inject({
        method: "POST",
        url: "/v1/auth/dev-login",
        payload: { handle: alias },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().user.handle).toBe(expected);
    }
  });

  it("serves spaces, hub graph with ETags, child hub portals, fold state, and ?stress=300 (A4)", async () => {
    const { app } = await createTestApp();
    const mayaToken = await loginAs(app, "maya");

    // Space detail with ETag + 304 Not Modified
    const spaceRes = await app.inject({
      method: "GET",
      url: "/v1/spaces/civic-record",
    });
    expect(spaceRes.statusCode).toBe(200);
    const etag = spaceRes.headers.etag as string;
    expect(etag).toBeTruthy();

    const notMod = await app.inject({
      method: "GET",
      url: "/v1/spaces/civic-record",
      headers: { "if-none-match": etag },
    });
    expect(notMod.statusCode).toBe(304);

    // Hub graph includes child hub portal + 4 subjects + cross links
    const graphRes = await app.inject({
      method: "GET",
      url: `/v1/hubs/${SEED_IDS.hubs.housingPolicy}/graph`,
    });
    expect(graphRes.statusCode).toBe(200);
    const graph = graphRes.json();
    expect(graph.subjects).toHaveLength(4);
    expect(graph.child_hubs).toHaveLength(1);
    expect(graph.child_hubs[0].hub.title).toBe("Municipal Zoning Reform");
    expect(graph.cross_links.length).toBeGreaterThanOrEqual(1);

    // Per-user fold state persistence
    const foldPut = await app.inject({
      method: "PUT",
      url: `/v1/hubs/${SEED_IDS.hubs.housingPolicy}/fold-state`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { folded: { [SEED_IDS.subjects.zoning]: true } },
    });
    expect(foldPut.statusCode).toBe(200);
    const foldGet = await app.inject({
      method: "GET",
      url: `/v1/hubs/${SEED_IDS.hubs.housingPolicy}/fold-state`,
      headers: { authorization: `Bearer ${mayaToken}` },
    });
    expect(foldGet.json().folded[SEED_IDS.subjects.zoning]).toBe(true);

    // Stress=300 benchmark hub (Acceptance Test A4)
    const stressRes = await app.inject({
      method: "GET",
      url: `/v1/hubs/${SEED_IDS.hubs.housingPolicy}/graph?stress=300`,
    });
    expect(stressRes.statusCode).toBe(200);
    const stressGraph = stressRes.json();
    expect(
      stressGraph.subjects.length +
        stressGraph.child_hubs.length +
        stressGraph.threads.length
    ).toBe(300);
  });

  it("enforces strict RLS / draft isolation (L1) across graph, thread, entry, compare, and search", async () => {
    const { app } = await createTestApp();
    const mayaToken = await loginAs(app, "maya");
    const elenaToken = await loginAs(app, "elena");

    // Member (Maya) can see draft thread, entry, and search results
    const mayaThread = await app.inject({
      method: "GET",
      url: `/v1/threads/${SEED_IDS.threads.draftFoiaFollowUp}`,
      headers: { authorization: `Bearer ${mayaToken}` },
    });
    expect(mayaThread.statusCode).toBe(200);

    const mayaSearch = await app.inject({
      method: "GET",
      url: "/v1/search?q=FOIA",
      headers: { authorization: `Bearer ${mayaToken}` },
    });
    expect(mayaSearch.json().hits.length).toBeGreaterThanOrEqual(1);

    // Non-member (Elena, Space B) and anonymous CANNOT see Space A draft anywhere
    for (const headers of [{ authorization: `Bearer ${elenaToken}` }, {}]) {
      const tRes = await app.inject({
        method: "GET",
        url: `/v1/threads/${SEED_IDS.threads.draftFoiaFollowUp}`,
        headers,
      });
      expect(tRes.statusCode).toBe(404);

      const eRes = await app.inject({
        method: "GET",
        url: `/v1/entries/${SEED_IDS.entries.draftFoiaMemo}`,
        headers,
      });
      expect(eRes.statusCode).toBe(404);

      const cmpRes = await app.inject({
        method: "GET",
        url: `/v1/compare?a=entry:${SEED_IDS.entries.draftFoiaMemo}&b=entry:${SEED_IDS.entries.calloway2021Interview}`,
        headers,
      });
      expect(cmpRes.statusCode).toBe(404);

      const sRes = await app.inject({
        method: "GET",
        url: "/v1/search?q=FOIA",
        headers,
      });
      const hitIds = sRes
        .json()
        .hits.map((h: { ref_id: string }) => h.ref_id);
      expect(hitIds).not.toContain(SEED_IDS.entries.draftFoiaMemo);

      const noMatchRes = await app.inject({
        method: "GET",
        url: "/v1/search?q=quantum+submarine+photosynthesis",
        headers,
      });
      expect(noMatchRes.json().matched).toBe(false);
      expect(noMatchRes.json().message).toBe("Nothing in this record mentions it");

      const gRes = await app.inject({
        method: "GET",
        url: `/v1/hubs/${SEED_IDS.hubs.housingPolicy}/graph`,
        headers,
      });
      const threadIds = gRes
        .json()
        .threads.map((x: { thread: { id: string } }) => x.thread.id);
      expect(threadIds).not.toContain(SEED_IDS.threads.draftFoiaFollowUp);
    }
  });

  it("verifies Compare LCS diff ('3 yrs, 7 mos'), version-to-version diff, and link suggestions", async () => {
    const { app } = await createTestApp();

    // C1: Sen. Calloway 2021 vs 2024 passage comparison
    const cmp = await app.inject({
      method: "GET",
      url: `/v1/compare?a=passage:${SEED_IDS.passages.calloway2021Quote}&b=passage:${SEED_IDS.passages.calloway2024Quote}`,
    });
    expect(cmp.statusCode).toBe(200);
    const body = cmp.json();
    expect(body.elapsed_label).toBe("3 yrs, 7 mos");
    expect(body.older.date).toBe("2021-03-14");
    expect(body.newer.date).toBe("2024-10-14");
    expect(body.diff.stats.removedWords).toBeGreaterThan(0);
    expect(body.diff.stats.addedWords).toBeGreaterThan(0);

    // Version-to-version diff on 2022 edited vote record
    const verCmp = await app.inject({
      method: "GET",
      url: `/v1/compare?a=version:${SEED_IDS.versions.calloway2022V1}&b=version:${SEED_IDS.versions.calloway2022V2}`,
    });
    expect(verCmp.statusCode).toBe(200);
    expect(verCmp.json().older.version.version_no).toBe(1);
    expect(verCmp.json().newer.version.version_no).toBe(2);

    // Link suggestions detect the opposing 2021 vs 2024 stance shift
    const sug = await app.inject({
      method: "GET",
      url: `/v1/links/suggestions?thread=${SEED_IDS.threads.rentPricingSoftware}`,
    });
    expect(sug.statusCode).toBe(200);
    expect(sug.json().suggestions.length).toBeGreaterThanOrEqual(1);
    expect(sug.json().suggestions[0].marker).toBe("These two may disagree");
  });

  it("enforces immutable entry_versions + required edit_note (G3), withdrawal snapshots, and publish checklist + CSV/MD import", async () => {
    const { app } = await createTestApp();
    const mayaToken = await loginAs(app, "maya");

    // Editing a published entry without edit_note fails with 422
    const badEdit = await app.inject({
      method: "PATCH",
      url: `/v1/entries/${SEED_IDS.entries.calloway2022VoteRecord}`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { body: "Updated body without note" },
    });
    expect(badEdit.statusCode).toBe(422);
    expect(badEdit.json().error.code).toBe("EDIT_NOTE_REQUIRED");

    // Editing with edit_note creates immutable v3
    const goodEdit = await app.inject({
      method: "PATCH",
      url: `/v1/entries/${SEED_IDS.entries.calloway2022VoteRecord}`,
      headers: {
        authorization: `Bearer ${mayaToken}`,
        "idempotency-key": "edit-vote-v3",
      },
      payload: {
        body: "Certified final tally: 8 Ayes, 3 Nays (addendum filed).",
        edit_note: "Added clerk addendum reference",
      },
    });
    expect(goodEdit.statusCode).toBe(200);
    expect(goodEdit.json().version.version_no).toBe(3);

    // Idempotency replay returns identical response without creating v4
    const replay = await app.inject({
      method: "PATCH",
      url: `/v1/entries/${SEED_IDS.entries.calloway2022VoteRecord}`,
      headers: {
        authorization: `Bearer ${mayaToken}`,
        "idempotency-key": "edit-vote-v3",
      },
      payload: {
        body: "Certified final tally: 8 Ayes, 3 Nays (addendum filed).",
        edit_note: "Added clerk addendum reference",
      },
    });
    expect(replay.headers["idempotency-replayed"]).toBe("true");
    const versions = await app.inject({
      method: "GET",
      url: `/v1/entries/${SEED_IDS.entries.calloway2022VoteRecord}/versions`,
    });
    expect(versions.json().items).toHaveLength(3);

    // Withdraw entry: public sees "Source withdrawn", responses retain snapshot text!
    const withdraw = await app.inject({
      method: "POST",
      url: `/v1/entries/${SEED_IDS.entries.calloway2024ForumVideo}/withdraw`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { reason: "Pending rights review" },
    });
    expect(withdraw.statusCode).toBe(200);

    const publicEntry = await app.inject({
      method: "GET",
      url: `/v1/entries/${SEED_IDS.entries.calloway2024ForumVideo}`,
    });
    expect(publicEntry.json().current_version.body).toBe("Source withdrawn");

    const respAfterWithdraw = await app.inject({
      method: "GET",
      url: `/v1/responses/${SEED_IDS.responses.elenaOnCalloway2024}`,
    });
    expect(respAfterWithdraw.statusCode).toBe(200);
    expect(respAfterWithdraw.json().source_withdrawn).toBe(true);
    expect(respAfterWithdraw.json().source_status_label).toBe("Source withdrawn");
    expect(respAfterWithdraw.json().anchor_entry_id).toBe(
      SEED_IDS.entries.calloway2024ForumVideo
    );
    expect(respAfterWithdraw.json().anchor_thread_id).toBe(
      SEED_IDS.threads.rentPricingSoftware
    );
    expect(respAfterWithdraw.json().anchor_current_body).toBe("Source withdrawn");
    expect(respAfterWithdraw.json().original_changed).toBe(false);
    expect(respAfterWithdraw.json().response.anchor_snapshot_text).toContain(
      "Modern pricing analytics software"
    );

    // Publish checklist fails on empty draft thread, succeeds with skip reason or after import
    const newThread = await app.inject({
      method: "POST",
      url: `/v1/hubs/${SEED_IDS.hubs.housingPolicy}/threads`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { title: "Imported Hearings", summary: "" },
    });
    const newThreadId = newThread.json().id as string;

    const failPub = await app.inject({
      method: "POST",
      url: `/v1/threads/${newThreadId}/publish`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: {},
    });
    expect(failPub.statusCode).toBe(422);
    expect(failPub.json().error.code).toBe("PUBLISH_CHECKLIST_FAILED");

    // Import CSV + Markdown entries
    const csvImp = await app.inject({
      method: "POST",
      url: `/v1/threads/${newThreadId}/import`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: {
        format: "csv",
        content:
          "title,source_name,source_date,kind,body\nHearing One,City Clerk,2024-05-01,record,Roll call 9-2",
      },
    });
    expect(csvImp.statusCode).toBe(201);
    expect(csvImp.json().imported_count).toBe(1);

    const mdImp = await app.inject({
      method: "POST",
      url: `/v1/threads/${newThreadId}/import`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: {
        format: "markdown",
        content:
          "## Hearing Two\n- source: Housing Board\n- date: 2024-06-15\nFull testimony text here.",
      },
    });
    expect(mdImp.statusCode).toBe(201);
    expect(mdImp.json().imported_count).toBe(1);

    // Publish with skip reason for empty summary
    const okPub = await app.inject({
      method: "POST",
      url: `/v1/threads/${newThreadId}/publish`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { skip_checklist_reason: "Live breaking hearing thread" },
    });
    expect(okPub.statusCode).toBe(200);
    expect(okPub.json().thread.status).toBe("published");
  });

  it("supports Capture (url, upload+transcript, book-photo+crop_box, inbox filing) & playable WAV audio chunks", async () => {
    const { app } = await createTestApp();
    const mayaToken = await loginAs(app, "maya");

    // Book photo capture with crop_box & fair-use verification
    const bookRes = await app.inject({
      method: "POST",
      url: "/v1/capture/book-photo",
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: {
        space_id: SEED_IDS.spaces.civicRecord,
        title: "Architecture of Light p. 42",
        source_name: "MIT Press",
        source_url: "https://mitpress.example.edu/architecture-of-light",
        prompt: "Use the paragraph where she explains window light",
        crop_box: { x: 0.1, y: 0.2, width: 0.8, height: 0.3, page_number: 42 },
      },
    });
    expect(bookRes.statusCode).toBe(201);
    expect(bookRes.json().media.kind).toBe("book_photo");
    expect(bookRes.json().verification.crop_box.page_number).toBe(42);

    // Upload audio triggers automatic transcription segments
    const uploadRes = await app.inject({
      method: "POST",
      url: "/v1/capture/upload",
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: {
        space_id: SEED_IDS.spaces.civicRecord,
        kind: "audio",
        media_kind: "audio",
        title: "Council Floor Clip",
        source_name: "City Broadcast",
        filename: "clip.mp3",
        mime: "audio/mpeg",
      },
    });
    expect(uploadRes.statusCode).toBe(201);
    expect(uploadRes.json().version.transcript.length).toBeGreaterThan(0);

    // Inbox lists newly captured items & filing moves entry into a thread
    const inbox = await app.inject({
      method: "GET",
      url: `/v1/inbox?space_id=${SEED_IDS.spaces.civicRecord}`,
      headers: { authorization: `Bearer ${mayaToken}` },
    });
    expect(inbox.statusCode).toBe(200);
    const capturedId = bookRes.json().entry.id as string;
    expect(
      inbox.json().items.some((x: { entry: { id: string } }) => x.entry.id === capturedId)
    ).toBe(true);

    const filed = await app.inject({
      method: "POST",
      url: `/v1/inbox/${capturedId}/file`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { thread_id: SEED_IDS.threads.upzoningBallotMeasures },
    });
    expect(filed.statusCode).toBe(200);
    expect(filed.json().thread_id).toBe(SEED_IDS.threads.upzoningBallotMeasures);

    // Audio playback serves real RIFF/WAVE playable WAV bytes
    const audioReq = await app.inject({
      method: "POST",
      url: "/v1/audio",
      payload: {
        target_type: "thread",
        target_id: SEED_IDS.threads.rentPricingSoftware,
      },
    });
    expect(audioReq.statusCode).toBe(200);
    const audioId = audioReq.json().id as string;

    const wavRes = await app.inject({
      method: "GET",
      url: `/v1/audio/${audioId}/chunk/0`,
    });
    expect(wavRes.statusCode).toBe(200);
    expect(wavRes.headers["content-type"]).toBe("audio/wav");
    expect(wavRes.rawPayload.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(wavRes.rawPayload.subarray(8, 12).toString("ascii")).toBe("WAVE");
  });

  it("enforces Responses & Reply Flags (F1-F6), Free Plan limits (K1), and NEVER gates responses/reply-flags", async () => {
    const { app } = await createTestApp();
    const samToken = await loginAs(app, "sam"); // Sam is on FREE plan!
    const mayaToken = await loginAs(app, "maya");
    const elenaToken = await loginAs(app, "elena");

    // Responses sorted source-backed first (Elena before Sam)
    const listRes = await app.inject({
      method: "GET",
      url: `/v1/passages/${SEED_IDS.passages.calloway2024Quote}/responses`,
    });
    expect(listRes.statusCode).toBe(200);
    const items = listRes.json().items;
    expect(items[0].response.has_sources).toBe(true);
    expect(items[1].response.has_sources).toBe(false);

    // Non-author (Elena) CANNOT overwrite Maya's Reply Flag
    const forbiddenFlag = await app.inject({
      method: "PUT",
      url: `/v1/responses/${SEED_IDS.responses.samOnCalloway2024}/reply-flag`,
      headers: { authorization: `Bearer ${elenaToken}` },
      payload: { body: "Spoofed flag" },
    });
    expect(forbiddenFlag.statusCode).toBe(403);

    // Quoted author (Maya) sets canonical Reply Flag on Sam's response
    const okFlag = await app.inject({
      method: "PUT",
      url: `/v1/responses/${SEED_IDS.responses.samOnCalloway2024}/reply-flag`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: {
        body: "Q&A did not address 2-4 unit operators; full transcript is linked.",
        canonical_group_id: SEED_IDS.replyFlags.canonicalGroupAlgorithmic,
      },
    });
    expect(okFlag.statusCode).toBe(200);
    expect(okFlag.json().state).toBe("answered");

    // Responder (Sam) replies ONCE (one level down); second reply rejected with 409
    const firstReply = await app.inject({
      method: "POST",
      url: `/v1/responses/${SEED_IDS.responses.samOnCalloway2024}/reply-flag/reply`,
      headers: { authorization: `Bearer ${samToken}` },
      payload: { body: "Thank you for verifying the Q&A transcript." },
    });
    expect(firstReply.statusCode).toBe(200);

    const secondReply = await app.inject({
      method: "POST",
      url: `/v1/responses/${SEED_IDS.responses.samOnCalloway2024}/reply-flag/reply`,
      headers: { authorization: `Bearer ${samToken}` },
      payload: { body: "Attempting a second nested reply." },
    });
    expect(secondReply.statusCode).toBe(409);

    // Free plan limits (K1): Sam already has 1 public hub; can create 2 more public + 1 draft, then 402!
    const h2 = await app.inject({
      method: "POST",
      url: `/v1/spaces/${SEED_IDS.spaces.samNotes}/hubs`,
      headers: { authorization: `Bearer ${samToken}` },
      payload: { title: "Public Hub 2", visibility: "public" },
    });
    expect(h2.statusCode).toBe(201);
    const h3 = await app.inject({
      method: "POST",
      url: `/v1/spaces/${SEED_IDS.spaces.samNotes}/hubs`,
      headers: { authorization: `Bearer ${samToken}` },
      payload: { title: "Public Hub 3", visibility: "public" },
    });
    expect(h3.statusCode).toBe(201);
    const h4Over = await app.inject({
      method: "POST",
      url: `/v1/spaces/${SEED_IDS.spaces.samNotes}/hubs`,
      headers: { authorization: `Bearer ${samToken}` },
      payload: { title: "Public Hub 4 (Over Free Limit)", visibility: "public" },
    });
    expect(h4Over.statusCode).toBe(402);

    const d1 = await app.inject({
      method: "POST",
      url: `/v1/spaces/${SEED_IDS.spaces.samNotes}/hubs`,
      headers: { authorization: `Bearer ${samToken}` },
      payload: { title: "Private Draft Hub 1", visibility: "draft" },
    });
    expect(d1.statusCode).toBe(201);
    const d2Over = await app.inject({
      method: "POST",
      url: `/v1/spaces/${SEED_IDS.spaces.samNotes}/hubs`,
      headers: { authorization: `Bearer ${samToken}` },
      payload: { title: "Private Draft Hub 2 (Over Free Limit)", visibility: "draft" },
    });
    expect(d2Over.statusCode).toBe(402);

    // Even while Sam is AT his Free plan hub limit, responding to a passage is NEVER gated!
    const freeResp = await app.inject({
      method: "POST",
      url: `/v1/passages/${SEED_IDS.passages.calloway2021Quote}/respond`,
      headers: { authorization: `Bearer ${samToken}` },
      payload: {
        space_id: SEED_IDS.spaces.samNotes,
        body: "Right of reply works unconditionally on Free plan.",
        has_sources: false,
      },
    });
    expect(freeResp.statusCode).toBe(201);
    const freeRespId = freeResp.json().response.id as string;
    expect(freeResp.json().anchor_entry_id).toBe(
      SEED_IDS.entries.calloway2021Interview
    );
    expect(freeResp.json().anchor_thread_id).toBe(
      SEED_IDS.threads.rentPricingSoftware
    );
    expect(freeResp.json().original_changed).toBe(false);

    // F5: Editing the anchored entry marks original_changed: true and exposes updated anchor_current_body
    const editAnchored = await app.inject({
      method: "PATCH",
      url: `/v1/entries/${SEED_IDS.entries.calloway2021Interview}`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: {
        body: "Updated transcript wording after broadcast tape verification.",
        edit_note: "Verified punctuation against WPRB archive tape",
      },
    });
    expect(editAnchored.statusCode).toBe(200);

    const driftedResp = await app.inject({
      method: "GET",
      url: `/v1/responses/${freeRespId}`,
    });
    expect(driftedResp.statusCode).toBe(200);
    expect(driftedResp.json().original_changed).toBe(true);
    expect(driftedResp.json().anchor_current_body).toContain(
      "Updated transcript wording"
    );
    expect(driftedResp.json().response.anchor_snapshot_text).toContain(
      "price-fixing by another name"
    );
  });

  it("supports billing usage/webhooks, JSON & Markdown export, oEmbed, and OpenAPI", async () => {
    const { app } = await createTestApp();
    const mayaToken = await loginAs(app, "maya");

    const usage = await app.inject({
      method: "GET",
      url: `/v1/billing/usage?space_id=${SEED_IDS.spaces.civicRecord}`,
      headers: { authorization: `Bearer ${mayaToken}` },
    });
    expect(usage.statusCode).toBe(200);
    expect(usage.json().guarantees.responses_gated).toBe(false);

    // Export Markdown
    const expCreate = await app.inject({
      method: "POST",
      url: "/v1/export",
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { space_id: SEED_IDS.spaces.civicRecord, format: "markdown" },
    });
    expect(expCreate.statusCode).toBe(201);
    const expGet = await app.inject({
      method: "GET",
      url: `/v1/export/${expCreate.json().id}`,
      headers: { authorization: `Bearer ${mayaToken}` },
    });
    expect(expGet.statusCode).toBe(200);
    expect(expGet.body).toContain("# Civic Record Export");

    // oEmbed & OpenAPI
    const oembed = await app.inject({
      method: "GET",
      url: `/v1/oembed?url=${encodeURIComponent(`http://localhost:3000/threads/${SEED_IDS.threads.rentPricingSoftware}`)}`,
    });
    expect(oembed.statusCode).toBe(200);
    expect(oembed.json().title).toBe("Rent-pricing software");

    const openapi = await app.inject({
      method: "GET",
      url: "/v1/openapi.json",
    });
    expect(openapi.statusCode).toBe(200);
    expect(openapi.json().openapi).toBe("3.1.0");
  });

  it("exercises spaces/members, subjects, layout, notes edit_history, reactions, follows, notifications, reports, pronunciations, and audio cache/cap", async () => {
    const { app } = await createTestApp();
    const mayaToken = await loginAs(app, "maya");
    const samToken = await loginAs(app, "sam");

    // Space PATCH & Member add/list/remove
    const spPatch = await app.inject({
      method: "PATCH",
      url: `/v1/spaces/${SEED_IDS.spaces.civicRecord}`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { name: "Civic Record Lab" },
    });
    expect(spPatch.statusCode).toBe(200);
    expect(spPatch.json().name).toBe("Civic Record Lab");

    const addMem = await app.inject({
      method: "POST",
      url: `/v1/spaces/${SEED_IDS.spaces.civicRecord}/members`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { email: "sam@example.com", role: "contributor" },
    });
    expect(addMem.statusCode).toBe(201);

    const rmMem = await app.inject({
      method: "DELETE",
      url: `/v1/spaces/${SEED_IDS.spaces.civicRecord}/members/${SEED_IDS.users.samRivera}`,
      headers: { authorization: `Bearer ${mayaToken}` },
    });
    expect(rmMem.statusCode).toBe(204);

    // Subject create/patch & hub layout save
    const sub = await app.inject({
      method: "POST",
      url: `/v1/hubs/${SEED_IDS.hubs.housingPolicy}/subjects`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { title: "Fair housing", color_token: "subject-violet" },
    });
    expect(sub.statusCode).toBe(201);

    const layout = await app.inject({
      method: "PUT",
      url: `/v1/hubs/${SEED_IDS.hubs.housingPolicy}/layout`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { position: { x: 12, y: -8, zoom: 1.1 } },
    });
    expect(layout.statusCode).toBe(200);

    // Notes create -> patch (appends edit_history) -> delete
    const noteCreate = await app.inject({
      method: "POST",
      url: "/v1/notes",
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: {
        target_type: "thread",
        target_id: SEED_IDS.threads.rentPricingSoftware,
        body: "Initial framing note.",
        framing_tag: "Context",
      },
    });
    expect(noteCreate.statusCode).toBe(201);
    const noteId = noteCreate.json().id as string;

    const notePatch = await app.inject({
      method: "PATCH",
      url: `/v1/notes/${noteId}`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { body: "Refined framing note.", edit_note: "Clarified scope" },
    });
    expect(notePatch.statusCode).toBe(200);
    expect(notePatch.json().edit_history).toHaveLength(1);

    const noteDel = await app.inject({
      method: "DELETE",
      url: `/v1/notes/${noteId}`,
      headers: { authorization: `Bearer ${mayaToken}` },
    });
    expect(noteDel.statusCode).toBe(204);

    // Reactions, Follows, Notifications, Reports, Pronunciations
    const reactPut = await app.inject({
      method: "PUT",
      url: `/v1/passages/${SEED_IDS.passages.calloway2021Quote}/reactions/strongest_point`,
      headers: { authorization: `Bearer ${samToken}` },
    });
    expect(reactPut.statusCode).toBe(200);

    const followPut = await app.inject({
      method: "PUT",
      url: "/v1/follows",
      headers: { authorization: `Bearer ${samToken}` },
      payload: { target_type: "hub", target_id: SEED_IDS.hubs.housingPolicy },
    });
    expect(followPut.statusCode).toBe(200);

    const notifs = await app.inject({
      method: "GET",
      url: "/v1/notifications",
      headers: { authorization: `Bearer ${mayaToken}` },
    });
    expect(notifs.statusCode).toBe(200);
    expect(notifs.json().unread_count).toBeGreaterThanOrEqual(1);

    const markRead = await app.inject({
      method: "POST",
      url: "/v1/notifications/read",
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { all: true },
    });
    expect(markRead.statusCode).toBe(200);
    expect(markRead.json().marked).toBeGreaterThanOrEqual(1);

    const rep = await app.inject({
      method: "POST",
      url: "/v1/reports",
      headers: { authorization: `Bearer ${samToken}` },
      payload: {
        target_type: "entry",
        target_id: SEED_IDS.entries.metroJournal2023Article,
        reason: "other",
        details: "Broken source URL check",
      },
    });
    expect(rep.statusCode).toBe(201);

    const pronPut = await app.inject({
      method: "PUT",
      url: `/v1/spaces/${SEED_IDS.spaces.civicRecord}/pronunciations`,
      headers: { authorization: `Bearer ${mayaToken}` },
      payload: { overrides: [{ term: "SB-412", phonetic: "Senate Bill four twelve" }] },
    });
    expect(pronPut.statusCode).toBe(200);

    // Suggested questions endpoint
    const sq = await app.inject({
      method: "GET",
      url: `/v1/hubs/${SEED_IDS.hubs.housingPolicy}/suggested-questions`,
    });
    expect(sq.statusCode).toBe(200);
    expect(sq.json().questions.length).toBeGreaterThanOrEqual(3);

    // Stripe webhook upgrades Sam's space from free -> pro
    const webhook = await app.inject({
      method: "POST",
      url: "/v1/billing/webhooks/stripe",
      payload: {
        type: "checkout.session.completed",
        data: { object: { space_id: SEED_IDS.spaces.samNotes, plan: "pro" } },
      },
    });
    expect(webhook.statusCode).toBe(200);
    const samUsage = await app.inject({
      method: "GET",
      url: `/v1/billing/usage?space_id=${SEED_IDS.spaces.samNotes}`,
      headers: { authorization: `Bearer ${samToken}` },
    });
    expect(samUsage.json().plan).toBe("pro");
  });

  it("enforces Free plan daily new audio generation cap while keeping cached playback unlimited, and persists mutations via FileBackedRepository", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "ct-api-test-"));
    const dataFile = join(tmpDir, "store.json");

    try {
      const { app } = await buildServer({ dataFilePath: dataFile });
      const samToken = await loginAs(app, "sam");

      // Create 6 distinct entries in Sam's free space and generate audio for each
      const entryIds: string[] = [];
      for (let i = 0; i < 6; i++) {
        const res = await app.inject({
          method: "POST",
          url: `/v1/threads/${SEED_IDS.threads.samResponseThread}/entries`,
          headers: { authorization: `Bearer ${samToken}` },
          payload: {
            kind: "document",
            title: `Sam Audio Entry ${i + 1}`,
            source_name: "Sam Notes",
            content_rights: "owned",
            body: `Unique audio script number ${i + 1} for free plan cap verification.`,
          },
        });
        expect(res.statusCode).toBe(201);
        entryIds.push(res.json().entry.id as string);
      }

      // First 5 new generations succeed (201)
      for (let i = 0; i < 5; i++) {
        const gen = await app.inject({
          method: "POST",
          url: "/v1/audio",
          headers: { authorization: `Bearer ${samToken}` },
          payload: { target_type: "entry", target_id: entryIds[i] },
        });
        expect(gen.statusCode).toBe(201);
      }

      // 6th NEW generation hits Free plan daily cap (429)
      const overCap = await app.inject({
        method: "POST",
        url: "/v1/audio",
        headers: { authorization: `Bearer ${samToken}` },
        payload: { target_type: "entry", target_id: entryIds[5] },
      });
      expect(overCap.statusCode).toBe(429);
      expect(overCap.json().error.code).toBe("AUDIO_DAILY_CAP");

      // Re-playing an ALREADY CACHED audio briefing remains unlimited (200)
      const cachedReplay = await app.inject({
        method: "POST",
        url: "/v1/audio",
        headers: { authorization: `Bearer ${samToken}` },
        payload: { target_type: "entry", target_id: entryIds[0] },
      });
      expect(cachedReplay.statusCode).toBe(200);
      expect(cachedReplay.json().cached).toBe(true);

      await app.close();

      // Re-boot a fresh server from the same dataFilePath and verify entries persisted!
      const { app: app2 } = await buildServer({ dataFilePath: dataFile });
      const check = await app2.inject({
        method: "GET",
        url: `/v1/entries/${entryIds[0]}`,
      });
      expect(check.statusCode).toBe(200);
      expect(check.json().entry.title).toBe("Sam Audio Entry 1");
      await app2.close();
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
