-- Common Thread v1 — Initial PostgreSQL 16 + pgvector + RLS Schema Migration
-- All primary keys use UUIDv7 supplied by the application layer.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Helper to resolve current authenticated user ID from session GUC
CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS uuid AS $$
DECLARE
  raw text;
BEGIN
  raw := current_setting('app.current_user_id', true);
  IF raw IS NULL OR raw = '' THEN
    RETURN NULL;
  END IF;
  RETURN raw::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

-- =============================================================================
-- 1. Users & Spaces
-- =============================================================================

CREATE TABLE users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  handle TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_url TEXT NULL,
  bio TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);

CREATE TABLE spaces (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES users(id),
  handle TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('person', 'org')),
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro', 'team', 'organization')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
CREATE INDEX idx_spaces_owner_id ON spaces(owner_id) WHERE deleted_at IS NULL;

CREATE TABLE space_members (
  space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'contributor')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL,
  PRIMARY KEY (space_id, user_id)
);
CREATE INDEX idx_space_members_user_id ON space_members(user_id) WHERE deleted_at IS NULL;

-- Membership helper for RLS
CREATE OR REPLACE FUNCTION app_is_space_member(p_space_id uuid) RETURNS boolean AS $$
DECLARE
  uid uuid := app_current_user_id();
BEGIN
  IF uid IS NULL THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM spaces s
    WHERE s.id = p_space_id AND s.owner_id = uid AND s.deleted_at IS NULL
  ) OR EXISTS (
    SELECT 1 FROM space_members sm
    WHERE sm.space_id = p_space_id AND sm.user_id = uid AND sm.deleted_at IS NULL
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- =============================================================================
-- 2. Hubs & Subjects (with Cycle Prevention)
-- =============================================================================

CREATE TABLE hubs (
  id UUID PRIMARY KEY,
  space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  parent_hub_id UUID NULL REFERENCES hubs(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'draft' CHECK (visibility IN ('draft', 'unlisted', 'public')),
  layout_default TEXT NOT NULL DEFAULT 'radial' CHECK (layout_default IN ('radial', 'list', 'grid')),
  position JSONB NOT NULL DEFAULT '{"x":0,"y":0}'::jsonb,
  comment_policy TEXT NOT NULL DEFAULT 'off' CHECK (comment_policy IN ('off', 'on')),
  suggested_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL,
  CONSTRAINT chk_hub_not_self_parent CHECK (parent_hub_id IS NULL OR parent_hub_id <> id)
);
CREATE INDEX idx_hubs_space_id ON hubs(space_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_hubs_parent_hub_id ON hubs(parent_hub_id) WHERE deleted_at IS NULL;

CREATE OR REPLACE FUNCTION check_hub_no_cycle() RETURNS trigger AS $$
DECLARE
  cursor_id UUID := NEW.parent_hub_id;
  hops INT := 0;
BEGIN
  WHILE cursor_id IS NOT NULL LOOP
    IF cursor_id = NEW.id THEN
      RAISE EXCEPTION 'Hub hierarchy cycle detected for hub %', NEW.id
        USING ERRCODE = 'check_violation';
    END IF;
    hops := hops + 1;
    IF hops > 128 THEN
      RAISE EXCEPTION 'Hub hierarchy depth exceeded safety cap'
        USING ERRCODE = 'check_violation';
    END IF;
    SELECT parent_hub_id INTO cursor_id FROM hubs WHERE id = cursor_id;
  END LOOP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_hubs_no_cycle
  BEFORE INSERT OR UPDATE OF parent_hub_id ON hubs
  FOR EACH ROW
  EXECUTE FUNCTION check_hub_no_cycle();

CREATE TABLE subjects (
  id UUID PRIMARY KEY,
  hub_id UUID NOT NULL REFERENCES hubs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  color_token TEXT NOT NULL CHECK (color_token IN (
    'subject-red', 'subject-gold', 'subject-blue',
    'subject-green', 'subject-violet', 'subject-teal'
  )),
  "order" INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
CREATE INDEX idx_subjects_hub_id ON subjects(hub_id) WHERE deleted_at IS NULL;

-- =============================================================================
-- 3. Threads, Thread Subjects & Thread Sections (FIX #4)
-- =============================================================================

CREATE TABLE threads (
  id UUID PRIMARY KEY,
  hub_id UUID NOT NULL REFERENCES hubs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  layout_default TEXT NOT NULL DEFAULT 'line' CHECK (layout_default IN ('line', 'reader', 'sources')),
  entry_order TEXT NOT NULL DEFAULT 'source_date' CHECK (entry_order IN ('source_date', 'event_date', 'manual')),
  visibility TEXT NOT NULL DEFAULT 'draft' CHECK (visibility IN ('draft', 'unlisted', 'public')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
CREATE INDEX idx_threads_hub_id ON threads(hub_id) WHERE deleted_at IS NULL;

CREATE TABLE thread_subjects (
  thread_id UUID NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (thread_id, subject_id)
);
CREATE INDEX idx_thread_subjects_subject_id ON thread_subjects(subject_id);

CREATE TABLE thread_sections (
  id UUID PRIMARY KEY,
  thread_id UUID NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('phase', 'event_group')),
  position INT NOT NULL DEFAULT 0,
  event_date DATE NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
CREATE INDEX idx_thread_sections_thread_id ON thread_sections(thread_id) WHERE deleted_at IS NULL;

-- =============================================================================
-- 4. Entries, Immutable Entry Versions, Media & Passages (FIX #2 + Principle 5)
-- =============================================================================

CREATE TABLE entries (
  id UUID PRIMARY KEY,
  space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  thread_id UUID NULL REFERENCES threads(id) ON DELETE SET NULL,
  section_id UUID NULL REFERENCES thread_sections(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN (
    'interview', 'video', 'record', 'book', 'article', 'image', 'document', 'audio'
  )),
  title TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT NULL,
  source_date DATE NULL,
  event_date DATE NULL,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  current_version_id UUID NULL,
  position_in_thread INT NOT NULL DEFAULT 0,
  is_key_moment BOOLEAN NOT NULL DEFAULT false,
  content_rights TEXT NOT NULL DEFAULT 'public_record' CHECK (content_rights IN (
    'owned', 'public_record', 'transcript', 'third_party_excerpt'
  )),
  withdrawn_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL,
  CONSTRAINT chk_excerpt_requires_source_url CHECK (
    content_rights <> 'third_party_excerpt' OR source_url IS NOT NULL
  )
);
CREATE INDEX idx_entries_space_id ON entries(space_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_entries_thread_id ON entries(thread_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_entries_inbox ON entries(space_id, added_at DESC) WHERE thread_id IS NULL AND deleted_at IS NULL;

CREATE TABLE entry_versions (
  id UUID PRIMARY KEY,
  entry_id UUID NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  version_no INT NOT NULL CHECK (version_no >= 1),
  body TEXT NOT NULL,
  context_before TEXT NULL,
  context_after TEXT NULL,
  transcript JSONB NULL,
  quote_summary TEXT NULL,
  edited_by UUID NOT NULL REFERENCES users(id),
  edit_note TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (entry_id, version_no)
);
CREATE INDEX idx_entry_versions_entry_id ON entry_versions(entry_id, version_no);

ALTER TABLE entries
  ADD CONSTRAINT fk_entries_current_version
  FOREIGN KEY (current_version_id) REFERENCES entry_versions(id)
  DEFERRABLE INITIALLY DEFERRED;

-- Principle 5: entry_versions are strictly immutable
CREATE OR REPLACE FUNCTION forbid_entry_version_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'entry_versions rows are immutable and cannot be updated or deleted'
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_entry_versions_immutable
  BEFORE UPDATE OR DELETE ON entry_versions
  FOR EACH ROW
  EXECUTE FUNCTION forbid_entry_version_mutation();

-- FIX #2: Fair-use excerpt length guard for third_party_excerpt entries
CREATE OR REPLACE FUNCTION check_entry_version_fair_use() RETURNS trigger AS $$
DECLARE
  v_rights TEXT;
BEGIN
  SELECT content_rights INTO v_rights FROM entries WHERE id = NEW.entry_id;
  IF v_rights = 'third_party_excerpt' THEN
    IF char_length(NEW.body) > 1500 THEN
      RAISE EXCEPTION 'third_party_excerpt body exceeds 1500 character fair-use limit'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.context_before IS NOT NULL AND char_length(NEW.context_before) > 500 THEN
      RAISE EXCEPTION 'third_party_excerpt context_before exceeds 500 character limit'
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.context_after IS NOT NULL AND char_length(NEW.context_after) > 500 THEN
      RAISE EXCEPTION 'third_party_excerpt context_after exceeds 500 character limit'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_entry_versions_fair_use
  BEFORE INSERT ON entry_versions
  FOR EACH ROW
  EXECUTE FUNCTION check_entry_version_fair_use();

CREATE TABLE media (
  id UUID PRIMARY KEY,
  entry_id UUID NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('video', 'audio', 'pdf', 'image', 'book_photo')),
  storage_key TEXT NOT NULL,
  duration_s NUMERIC NULL,
  mime TEXT NOT NULL,
  checksum TEXT NOT NULL,
  crop_box JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
CREATE INDEX idx_media_entry_id ON media(entry_id) WHERE deleted_at IS NULL;

CREATE TABLE passages (
  id UUID PRIMARY KEY,
  entry_version_id UUID NOT NULL REFERENCES entry_versions(id) ON DELETE CASCADE,
  start_offset INT NOT NULL CHECK (start_offset >= 0),
  end_offset INT NOT NULL CHECK (end_offset >= start_offset),
  text TEXT NOT NULL,
  speaker TEXT NULL,
  timecode_start NUMERIC NULL,
  timecode_end NUMERIC NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
CREATE INDEX idx_passages_entry_version_id ON passages(entry_version_id) WHERE deleted_at IS NULL;

-- =============================================================================
-- 5. Notes, Links, Responses & Guaranteed Right of Reply (FIX #3)
-- =============================================================================

CREATE TABLE notes (
  id UUID PRIMARY KEY,
  author_id UUID NOT NULL REFERENCES users(id),
  target_type TEXT NOT NULL CHECK (target_type IN ('thread', 'entry', 'passage')),
  target_id UUID NOT NULL,
  body TEXT NOT NULL,
  framing_tag TEXT NULL,
  edit_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
CREATE INDEX idx_notes_target ON notes(target_type, target_id) WHERE deleted_at IS NULL;

CREATE TABLE links (
  id UUID PRIMARY KEY,
  from_ref_type TEXT NOT NULL CHECK (from_ref_type IN ('entry', 'passage')),
  from_ref_id UUID NOT NULL,
  to_ref_type TEXT NOT NULL CHECK (to_ref_type IN ('entry', 'passage')),
  to_ref_id UUID NOT NULL,
  label TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
CREATE INDEX idx_links_from ON links(from_ref_type, from_ref_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_links_to ON links(to_ref_type, to_ref_id) WHERE deleted_at IS NULL;

CREATE TABLE responses (
  id UUID PRIMARY KEY,
  space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  thread_id UUID NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  anchor_passage_id UUID NOT NULL REFERENCES passages(id),
  anchor_version_id UUID NOT NULL REFERENCES entry_versions(id),
  anchor_snapshot_text TEXT NOT NULL,
  author_id UUID NOT NULL REFERENCES users(id),
  has_sources BOOLEAN NOT NULL DEFAULT false,
  state TEXT NOT NULL DEFAULT 'published' CHECK (state IN ('draft', 'published', 'withdrawn')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
CREATE INDEX idx_responses_anchor ON responses(anchor_passage_id, has_sources DESC, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE reply_flags (
  id UUID PRIMARY KEY,
  response_id UUID NOT NULL UNIQUE REFERENCES responses(id) ON DELETE CASCADE,
  by_author_id UUID NOT NULL REFERENCES users(id),
  body TEXT NULL,
  reply_thread_id UUID NULL REFERENCES threads(id) ON DELETE SET NULL,
  canonical_group_id UUID NULL,
  responder_reply_body TEXT NULL,
  state TEXT NOT NULL DEFAULT 'notified' CHECK (state IN ('none', 'notified', 'answered')),
  notified_at TIMESTAMPTZ NULL,
  answered_at TIMESTAMPTZ NULL,
  edit_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
CREATE INDEX idx_reply_flags_canonical_group ON reply_flags(canonical_group_id)
  WHERE canonical_group_id IS NOT NULL AND deleted_at IS NULL;

-- =============================================================================
-- 6. Reactions, Follows, Notifications, Audio, Search, Audit, Usage, Reports
-- =============================================================================

CREATE TABLE reactions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  passage_id UUID NOT NULL REFERENCES passages(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('strongest_point', 'needs_source', 'useful')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL,
  UNIQUE (user_id, passage_id, kind)
);
CREATE INDEX idx_reactions_passage_id ON reactions(passage_id) WHERE deleted_at IS NULL;

CREATE TABLE follows (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('space', 'hub', 'thread')),
  target_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, target_type, target_id)
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  read_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user_id ON notifications(user_id, created_at DESC);

CREATE TABLE generated_audio (
  id UUID PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('hub', 'thread', 'entry')),
  target_id UUID NOT NULL,
  version_hash TEXT NOT NULL,
  voice_set TEXT NOT NULL DEFAULT 'default-3voice',
  storage_key TEXT NOT NULL,
  duration_s NUMERIC NOT NULL,
  chunks JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL,
  UNIQUE (target_type, target_id, version_hash, voice_set)
);

CREATE TABLE search_documents (
  id UUID PRIMARY KEY,
  ref_type TEXT NOT NULL CHECK (ref_type IN ('hub', 'thread', 'entry', 'passage', 'note')),
  ref_id UUID NOT NULL,
  space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  hub_id UUID NULL REFERENCES hubs(id) ON DELETE CASCADE,
  visibility TEXT NOT NULL CHECK (visibility IN ('draft', 'unlisted', 'public')),
  text TEXT NOT NULL,
  tsv TSVECTOR GENERATED ALWAYS AS (to_tsvector('english', text)) STORED,
  embedding VECTOR(1536) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (ref_type, ref_id)
);
CREATE INDEX idx_search_documents_tsv ON search_documents USING GIN (tsv);
CREATE INDEX idx_search_documents_embedding ON search_documents USING hnsw (embedding vector_cosine_ops);
CREATE INDEX idx_search_documents_scope ON search_documents(space_id, hub_id, visibility);

CREATE TABLE audit_events (
  id UUID PRIMARY KEY,
  actor_id UUID NULL REFERENCES users(id),
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id UUID NOT NULL,
  diff JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_events_target ON audit_events(target_type, target_id, created_at DESC);

CREATE TABLE usage_events (
  id UUID PRIMARY KEY,
  space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  amount NUMERIC NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_usage_events_space_kind_day ON usage_events(space_id, kind, created_at DESC);

CREATE TABLE reports (
  id UUID PRIMARY KEY,
  reporter_id UUID NOT NULL REFERENCES users(id),
  target_type TEXT NOT NULL,
  target_id UUID NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('harassment', 'misrepresentation', 'spam', 'illegal', 'other')),
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'resolved', 'dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);

CREATE TABLE pronunciation_overrides (
  id UUID PRIMARY KEY,
  space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  term TEXT NOT NULL,
  phonetic TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ NULL
);
CREATE UNIQUE INDEX idx_pronunciation_space_term
  ON pronunciation_overrides(space_id, lower(term))
  WHERE deleted_at IS NULL;

-- =============================================================================
-- 7. Row Level Security (RLS) Policies
-- =============================================================================

ALTER TABLE hubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE thread_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE entry_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE passages ENABLE ROW LEVEL SECURITY;
ALTER TABLE responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE reply_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE search_documents ENABLE ROW LEVEL SECURITY;

-- Hubs: public/unlisted readable; draft only by space members
CREATE POLICY hubs_read ON hubs
  FOR SELECT USING (
    deleted_at IS NULL AND (
      visibility IN ('public', 'unlisted') OR app_is_space_member(space_id)
    )
  );
CREATE POLICY hubs_write ON hubs
  FOR ALL USING (app_is_space_member(space_id))
  WITH CHECK (app_is_space_member(space_id));

-- Subjects inherit parent hub visibility
CREATE POLICY subjects_read ON subjects
  FOR SELECT USING (
    deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM hubs h
      WHERE h.id = subjects.hub_id AND h.deleted_at IS NULL
        AND (h.visibility IN ('public', 'unlisted') OR app_is_space_member(h.space_id))
    )
  );
CREATE POLICY subjects_write ON subjects
  FOR ALL USING (
    EXISTS (SELECT 1 FROM hubs h WHERE h.id = subjects.hub_id AND app_is_space_member(h.space_id))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM hubs h WHERE h.id = subjects.hub_id AND app_is_space_member(h.space_id))
  );

-- Threads: draft threads are strictly invisible to non-members (Acceptance Test L1)
CREATE POLICY threads_read ON threads
  FOR SELECT USING (
    deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM hubs h
      WHERE h.id = threads.hub_id AND h.deleted_at IS NULL
        AND (
          (threads.visibility IN ('public', 'unlisted') AND h.visibility IN ('public', 'unlisted'))
          OR app_is_space_member(h.space_id)
        )
    )
  );
CREATE POLICY threads_write ON threads
  FOR ALL USING (
    EXISTS (SELECT 1 FROM hubs h WHERE h.id = threads.hub_id AND app_is_space_member(h.space_id))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM hubs h WHERE h.id = threads.hub_id AND app_is_space_member(h.space_id))
  );

-- Thread sections inherit parent thread visibility
CREATE POLICY thread_sections_read ON thread_sections
  FOR SELECT USING (
    deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM threads t
      JOIN hubs h ON h.id = t.hub_id
      WHERE t.id = thread_sections.thread_id AND t.deleted_at IS NULL
        AND ((t.visibility IN ('public', 'unlisted') AND h.visibility IN ('public', 'unlisted')) OR app_is_space_member(h.space_id))
    )
  );

-- Entries: Inbox entries (thread_id IS NULL) are private to space members; filed entries inherit thread visibility
CREATE POLICY entries_read ON entries
  FOR SELECT USING (
    deleted_at IS NULL AND (
      app_is_space_member(space_id)
      OR (
        thread_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM threads t
          JOIN hubs h ON h.id = t.hub_id
          WHERE t.id = entries.thread_id AND t.deleted_at IS NULL
            AND t.visibility IN ('public', 'unlisted')
            AND h.visibility IN ('public', 'unlisted')
        )
      )
    )
  );
CREATE POLICY entries_write ON entries
  FOR ALL USING (app_is_space_member(space_id))
  WITH CHECK (app_is_space_member(space_id));

-- Entry versions inherit entry readability
CREATE POLICY entry_versions_read ON entry_versions
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM entries e WHERE e.id = entry_versions.entry_id)
  );
CREATE POLICY entry_versions_insert ON entry_versions
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM entries e WHERE e.id = entry_versions.entry_id AND app_is_space_member(e.space_id))
  );

-- Passages inherit entry_version readability
CREATE POLICY passages_read ON passages
  FOR SELECT USING (
    deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM entry_versions ev WHERE ev.id = passages.entry_version_id
    )
  );

-- Responses: published readable by all; drafts only by responder's space members
CREATE POLICY responses_read ON responses
  FOR SELECT USING (
    deleted_at IS NULL AND (state = 'published' OR app_is_space_member(space_id))
  );

-- Reply flags: non-hideable on visible responses (Principle 4)
CREATE POLICY reply_flags_read ON reply_flags
  FOR SELECT USING (
    deleted_at IS NULL AND EXISTS (
      SELECT 1 FROM responses r WHERE r.id = reply_flags.response_id
    )
  );

-- Notifications: private to recipient
CREATE POLICY notifications_owner ON notifications
  FOR ALL USING (user_id = app_current_user_id())
  WITH CHECK (user_id = app_current_user_id());

-- Search documents: draft documents visible only to space members
CREATE POLICY search_documents_read ON search_documents
  FOR SELECT USING (
    visibility = 'public' OR app_is_space_member(space_id)
  );
