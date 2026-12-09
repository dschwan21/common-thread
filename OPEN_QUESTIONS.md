# Common Thread — Open Questions & Decision Log

## Resolved for v1

1. **Launch wedge**: Public-figure & policy accountability / ongoing journalistic & civic beats.
2. **Author dispute mechanism**: Single non-hideable **Author's Reply Flag** per response (reusable across duplicate points via `canonical_group_id`). No unilateral author "Misrepresenting" veto badge in v1.
3. **Free plan audio**: Unlimited playback of already-cached generated audio; daily cap (5/day) on generating *new* synthetic audio briefings.
4. **Reader comments**: Cut from v1 (`hub.comment_policy` defaults to `'off'`). Discourse flows through anchored **Responses** (with optional sources) and **Passage Reactions** (`strongest_point`, `needs_source`, `useful`).
5. **Free plan workspace limits**: 3 public hubs + 1 private/draft hub, up to 200 entries total.
6. **Working name**: Common Thread.
7. **Fair-use boundary**: `third_party_excerpt` enforces bounded passage length (≤ 1,500 chars) + bounded surrounding context (≤ 500 chars each) + required canonical `source_url`; full text permitted only for `owned`, `public_record`, and `transcript`.

## Deferred to v2

1. **Cited Studio Briefings**: v1 Studio Ask Question mode returns grounded pointers only (Principle 1). v2 may add inline cited narrative briefings that strictly link every sentence to a passage ID.
2. **Federated / Cross-Instance Hubs**: Whether spaces on self-hosted instances can anchor Responses across domains (ActivityPub / ATProto bridge).
3. **Collaborative Real-Time Editing**: v1 uses optimistic concurrency + immutable `entry_versions`; real-time CRDT editing on draft notes/threads is deferred to v2.
4. **Custom Domain Mapping for Org Spaces**: Custom CNAME support for `organization` plan spaces.
5. **Automated Transcript Diarization Pipeline**: v1 accepts structured transcript JSON segments or provider transcription; live speaker diarization tuning is deferred to v2.
