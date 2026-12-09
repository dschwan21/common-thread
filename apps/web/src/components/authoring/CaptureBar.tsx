"use client";

import React, { useState } from "react";
import {
  Badge,
  Button,
  Card,
  SegmentedControl,
  VoiceBlock,
} from "@common-thread/ui";
import {
  ENTRY_KINDS,
  FAIR_USE_LIMITS,
  type ContentRights,
  type CropBox,
  type Entry,
  type EntryKind,
  type EntryVersion,
  type MediaKind,
  type TranscriptSegment,
} from "@common-thread/schema";
import { apiFetch } from "@/lib/api";

type CaptureTab = "url" | "upload" | "book_photo" | "text";

interface CaptureResultPayload {
  entry: Entry;
  version: EntryVersion;
  extraction?: {
    mode: string;
    fair_use_truncated: boolean;
    warnings: string[];
  };
  verification?: {
    crop_box: CropBox;
    confidence: number;
    prompt: string | null;
    suggested_citation?: {
      title?: string;
      publisher?: string;
      page_number?: number;
    };
  };
}

export interface CaptureBarProps {
  spaceId: string;
  onCaptured: (result: CaptureResultPayload) => void;
}

const INPUT_STYLE: React.CSSProperties = {
  width: "100%",
  padding: "9px 12px",
  borderRadius: "8px",
  border: "1px solid var(--line)",
  background: "var(--surface-0)",
  color: "var(--ink)",
  fontSize: "14px",
  fontFamily: "var(--font-sans)",
};

const LABEL_STYLE: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "5px",
  fontSize: "12.5px",
  fontWeight: 600,
  color: "var(--ink-muted)",
};

function readFileAsBase64(file: File): Promise<{ base64: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.onload = () => {
      const dataUrl = String(reader.result ?? "");
      const comma = dataUrl.indexOf(",");
      const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
      resolve({ base64, dataUrl });
    };
    reader.readAsDataURL(file);
  });
}

export function CaptureBar({ spaceId, onCaptured }: CaptureBarProps) {
  const [tab, setTab] = useState<CaptureTab>("url");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<CaptureResultPayload | null>(null);

  // Tab 1: URL capture (G1)
  const [urlValue, setUrlValue] = useState("");
  const [urlTitle, setUrlTitle] = useState("");
  const [urlSourceName, setUrlSourceName] = useState("");
  const [urlExcerpt, setUrlExcerpt] = useState("");
  const [urlRights, setUrlRights] = useState<ContentRights>("third_party_excerpt");

  // Tab 2: Upload file + auto-transcription (G2)
  const [uploadFileName, setUploadFileName] = useState<string | null>(null);
  const [uploadMime, setUploadMime] = useState("audio/mpeg");
  const [uploadBase64, setUploadBase64] = useState<string | undefined>(undefined);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadSourceName, setUploadSourceName] = useState("");
  const [uploadDate, setUploadDate] = useState(new Date().toISOString().slice(0, 10));
  const [uploadKind, setUploadKind] = useState<EntryKind>("audio");
  const [uploadMediaKind, setUploadMediaKind] = useState<MediaKind>("audio");

  // Tab 3: Book page photo + guided prompt + crop_box verification (FIX #2)
  const [bookPhotoPreview, setBookPhotoPreview] = useState<string | null>(null);
  const [bookPhotoBase64, setBookPhotoBase64] = useState<string | undefined>(undefined);
  const [bookPhotoMime, setBookPhotoMime] = useState("image/jpeg");
  const [bookTitle, setBookTitle] = useState("");
  const [bookSourceName, setBookSourceName] = useState("");
  const [bookSourceUrl, setBookSourceUrl] = useState("https://books.example.org/edition");
  const [bookPrompt, setBookPrompt] = useState(
    "Use the paragraph where she explains window light"
  );
  const [bookQuoteOverride, setBookQuoteOverride] = useState("");
  const [bookCropBox, setBookCropBox] = useState<CropBox>({
    x: 0.08,
    y: 0.24,
    width: 0.84,
    height: 0.28,
    page_number: 42,
  });

  // Tab 4: Paste text
  const [textTitle, setTextTitle] = useState("");
  const [textKind, setTextKind] = useState<EntryKind>("document");
  const [textSourceName, setTextSourceName] = useState("");
  const [textSourceUrl, setTextSourceUrl] = useState("");
  const [textDate, setTextDate] = useState(new Date().toISOString().slice(0, 10));
  const [textRights, setTextRights] = useState<ContentRights>("public_record");
  const [textBody, setTextBody] = useState("");

  const handleUploadFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadFileName(file.name);
    setUploadMime(file.type || "application/octet-stream");
    if (!uploadTitle) setUploadTitle(file.name.replace(/\.[^.]+$/, ""));
    if (file.type.startsWith("audio/")) {
      setUploadKind("audio");
      setUploadMediaKind("audio");
    } else if (file.type.startsWith("video/")) {
      setUploadKind("video");
      setUploadMediaKind("video");
    } else if (file.type === "application/pdf") {
      setUploadKind("document");
      setUploadMediaKind("pdf");
    } else if (file.type.startsWith("image/")) {
      setUploadKind("image");
      setUploadMediaKind("image");
    }
    try {
      const { base64 } = await readFileAsBase64(file);
      setUploadBase64(base64);
    } catch {
      setError("Failed to read uploaded file.");
    }
  };

  const handleBookPhotoFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBookPhotoMime(file.type || "image/jpeg");
    try {
      const { base64, dataUrl } = await readFileAsBase64(file);
      setBookPhotoBase64(base64);
      setBookPhotoPreview(dataUrl);
    } catch {
      setError("Failed to read book page photo.");
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      let result: CaptureResultPayload;
      if (tab === "url") {
        result = await apiFetch<CaptureResultPayload>("/v1/capture/url", {
          method: "POST",
          body: JSON.stringify({
            space_id: spaceId,
            url: urlValue.trim(),
            title: urlTitle.trim() || undefined,
            source_name: urlSourceName.trim() || undefined,
            excerpt: urlExcerpt.trim() || undefined,
            content_rights: urlRights,
          }),
        });
        setUrlValue("");
        setUrlTitle("");
        setUrlExcerpt("");
      } else if (tab === "upload") {
        result = await apiFetch<CaptureResultPayload>("/v1/capture/upload", {
          method: "POST",
          body: JSON.stringify({
            space_id: spaceId,
            kind: uploadKind,
            media_kind: uploadMediaKind,
            title: uploadTitle.trim() || uploadFileName || "Uploaded Source",
            source_name: uploadSourceName.trim() || "Primary Recording",
            source_date: uploadDate || null,
            mime: uploadMime,
            filename: uploadFileName ?? "recording.mp3",
            data_base64: uploadBase64,
            content_rights: "public_record",
          }),
        });
        setUploadTitle("");
        setUploadFileName(null);
        setUploadBase64(undefined);
      } else if (tab === "book_photo") {
        result = await apiFetch<CaptureResultPayload>("/v1/capture/book-photo", {
          method: "POST",
          body: JSON.stringify({
            space_id: spaceId,
            title: bookTitle.trim() || "Book Page Excerpt",
            source_name: bookSourceName.trim() || "Physical Book Edition",
            source_url: bookSourceUrl.trim(),
            mime: bookPhotoMime,
            data_base64: bookPhotoBase64,
            instruction: bookPrompt.trim() || undefined,
            crop_box: bookCropBox,
            extracted_quote: bookQuoteOverride.trim() || undefined,
          }),
        });
        if (result.verification?.crop_box) {
          setBookCropBox(result.verification.crop_box);
        }
      } else {
        result = await apiFetch<CaptureResultPayload>("/v1/capture/text", {
          method: "POST",
          body: JSON.stringify({
            space_id: spaceId,
            kind: textKind,
            title: textTitle.trim(),
            source_name: textSourceName.trim(),
            source_url: textSourceUrl.trim() || null,
            source_date: textDate || null,
            content_rights: textRights,
            body: textBody.trim(),
          }),
        });
        setTextTitle("");
        setTextBody("");
      }

      setLastResult(result);
      onCaptured(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Capture failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const transcriptSegments: TranscriptSegment[] =
    lastResult?.version?.transcript ?? [];

  return (
    <Card padding="lg" data-testid="capture-bar">
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          marginBottom: "16px",
        }}
      >
        <div>
          <div
            style={{
              fontSize: "11px",
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "var(--ink-muted)",
            }}
          >
            Fast Capture
          </div>
          <h2 style={{ margin: "2px 0 0 0", fontSize: "20px", fontWeight: 700 }}>
            Add primary source to Inbox
          </h2>
        </div>

        <SegmentedControl<CaptureTab>
          ariaLabel="Capture mode"
          value={tab}
          onChange={(next) => {
            setTab(next);
            setError(null);
          }}
          options={[
            { value: "url", label: "Paste a link" },
            { value: "upload", label: "Upload file" },
            { value: "book_photo", label: "Book page photo" },
            { value: "text", label: "Paste text" },
          ]}
        />
      </div>

      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", flexDirection: "column", gap: "12px" }}
      >
        {tab === "url" && (
          <>
            <label style={LABEL_STYLE}>
              Source URL
              <input
                type="url"
                required
                placeholder="https://example.org/hearing-article"
                value={urlValue}
                onChange={(e) => setUrlValue(e.target.value)}
                style={INPUT_STYLE}
              />
            </label>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: "12px",
              }}
            >
              <label style={LABEL_STYLE}>
                Optional Title Override
                <input
                  type="text"
                  placeholder="Auto-extracted from page"
                  value={urlTitle}
                  onChange={(e) => setUrlTitle(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Publisher / Source Name
                <input
                  type="text"
                  placeholder="Auto-extracted"
                  value={urlSourceName}
                  onChange={(e) => setUrlSourceName(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Content Rights
                <select
                  value={urlRights}
                  onChange={(e) => setUrlRights(e.target.value as ContentRights)}
                  style={INPUT_STYLE}
                >
                  <option value="third_party_excerpt">
                    Third-party excerpt (fair-use bounded ≤1,500 chars)
                  </option>
                  <option value="public_record">Public record (full text)</option>
                  <option value="owned">Owned primary text</option>
                  <option value="transcript">Transcript</option>
                </select>
              </label>
            </div>
            <label style={LABEL_STYLE}>
              Optional Quoted Passage (max {FAIR_USE_LIMITS.maxExcerptChars} chars for third-party excerpts)
              <textarea
                rows={3}
                placeholder="Leave blank to auto-extract the main passage from the URL…"
                value={urlExcerpt}
                onChange={(e) => setUrlExcerpt(e.target.value)}
                style={INPUT_STYLE}
              />
            </label>
          </>
        )}

        {tab === "upload" && (
          <>
            <label style={LABEL_STYLE}>
              Choose Audio, Video, PDF, or Image File
              <input
                type="file"
                accept="audio/*,video/*,application/pdf,image/*,.txt,.md"
                onChange={(e) => void handleUploadFileChange(e)}
                style={INPUT_STYLE}
              />
            </label>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "12px",
              }}
            >
              <label style={LABEL_STYLE}>
                Entry Title
                <input
                  type="text"
                  required
                  placeholder="Committee Hearing Recording"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Source Name
                <input
                  type="text"
                  required
                  placeholder="City Council Audio Archive"
                  value={uploadSourceName}
                  onChange={(e) => setUploadSourceName(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Media Kind
                <select
                  value={uploadMediaKind}
                  onChange={(e) => {
                    const mk = e.target.value as MediaKind;
                    setUploadMediaKind(mk);
                    if (mk === "audio") setUploadKind("audio");
                    else if (mk === "video") setUploadKind("video");
                    else if (mk === "pdf") setUploadKind("document");
                    else if (mk === "image") setUploadKind("image");
                  }}
                  style={INPUT_STYLE}
                >
                  <option value="audio">Audio (auto-transcribes)</option>
                  <option value="video">Video (auto-transcribes)</option>
                  <option value="pdf">PDF Document</option>
                  <option value="image">Image / Exhibit</option>
                </select>
              </label>
              <label style={LABEL_STYLE}>
                Source Date
                <input
                  type="date"
                  value={uploadDate}
                  onChange={(e) => setUploadDate(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
            </div>
            <p style={{ margin: 0, fontSize: "12.5px", color: "var(--ink-muted)" }}>
              Audio and video uploads automatically run word-timestamped transcription so you can
              highlight passages by timecode.
            </p>
          </>
        )}

        {tab === "book_photo" && (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: "12px",
              }}
            >
              <label style={LABEL_STYLE}>
                Book Page Photo
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleBookPhotoFileChange(e)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Book Title / Chapter
                <input
                  type="text"
                  required
                  placeholder="Urban Housing Markets, Ch. 4"
                  value={bookTitle}
                  onChange={(e) => setBookTitle(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Author & Publisher
                <input
                  type="text"
                  required
                  placeholder="Dr. H. Lin — Civic Press"
                  value={bookSourceName}
                  onChange={(e) => setBookSourceName(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Canonical Edition URL (required for fair-use book excerpt)
                <input
                  type="url"
                  required
                  value={bookSourceUrl}
                  onChange={(e) => setBookSourceUrl(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
            </div>

            <label style={LABEL_STYLE}>
              Guided Extraction Prompt
              <input
                type="text"
                placeholder='e.g. "Use the paragraph where she explains window light"'
                value={bookPrompt}
                onChange={(e) => setBookPrompt(e.target.value)}
                style={INPUT_STYLE}
              />
            </label>

            {/* Side-by-side book photo with highlighted crop_box verification (FIX #2) */}
            <div
              data-testid="book-photo-crop-preview"
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(200px, 260px) minmax(0, 1fr)",
                gap: "16px",
                padding: "12px",
                borderRadius: "10px",
                border: "1px solid var(--line)",
                background: "var(--surface-0)",
              }}
            >
              <div
                style={{
                  position: "relative",
                  aspectRatio: "3 / 4",
                  borderRadius: "8px",
                  overflow: "hidden",
                  border: "1px solid var(--line)",
                  background: "#FAF8F4",
                  color: "#18181B",
                }}
              >
                {bookPhotoPreview ? (
                  <img
                    src={bookPhotoPreview}
                    alt="Uploaded book page preview"
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <div
                    style={{
                      padding: "14px",
                      fontFamily: "var(--font-serif)",
                      fontSize: "10px",
                      lineHeight: 1.5,
                      color: "#57534E",
                    }}
                  >
                    <div style={{ fontWeight: 700, marginBottom: "8px" }}>
                      Page {bookCropBox.page_number ?? 42}
                    </div>
                    <p style={{ margin: "0 0 8px 0" }}>
                      Prior municipal surveys tracked vacancy tightness across
                      inner-ring apartment districts.
                    </p>
                    <p style={{ margin: "0 0 8px 0", color: "#14161C" }}>
                      Highlighted fair-use excerpt target paragraph aligned with
                      crop box coordinates.
                    </p>
                    <p style={{ margin: 0 }}>
                      Subsequent chapters examine compliance filings and regional
                      rent indices.
                    </p>
                  </div>
                )}
                {/* Highlighted crop_box overlay */}
                <div
                  aria-label="Highlighted book crop region"
                  style={{
                    position: "absolute",
                    left: `${bookCropBox.x * 100}%`,
                    top: `${bookCropBox.y * 100}%`,
                    width: `${bookCropBox.width * 100}%`,
                    height: `${bookCropBox.height * 100}%`,
                    border: "2px solid #EDA200",
                    background: "rgba(255, 224, 102, 0.28)",
                    borderRadius: "4px",
                    pointerEvents: "none",
                  }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Badge variant="neutral">Fair-use crop verification</Badge>
                  <span style={{ fontSize: "12px", color: "var(--ink-muted)" }}>
                    Page {bookCropBox.page_number ?? 1} · box (
                    {Math.round(bookCropBox.x * 100)}%, {Math.round(bookCropBox.y * 100)}%)
                  </span>
                </div>
                <label style={LABEL_STYLE}>
                  Page Number
                  <input
                    type="number"
                    min={1}
                    value={bookCropBox.page_number ?? 1}
                    onChange={(e) =>
                      setBookCropBox((prev) => ({
                        ...prev,
                        page_number: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    style={INPUT_STYLE}
                  />
                </label>
                <label style={LABEL_STYLE}>
                  Verified Excerpt (optional manual edit before capture)
                  <textarea
                    rows={3}
                    placeholder="Leave blank to let the guided extractor pull the quoted paragraph…"
                    value={bookQuoteOverride}
                    onChange={(e) => setBookQuoteOverride(e.target.value)}
                    style={INPUT_STYLE}
                  />
                </label>
              </div>
            </div>
          </>
        )}

        {tab === "text" && (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "12px",
              }}
            >
              <label style={LABEL_STYLE}>
                Title
                <input
                  type="text"
                  required
                  placeholder="Hearing Transcript Excerpt"
                  value={textTitle}
                  onChange={(e) => setTextTitle(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Entry Kind
                <select
                  value={textKind}
                  onChange={(e) => setTextKind(e.target.value as EntryKind)}
                  style={INPUT_STYLE}
                >
                  {ENTRY_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
              <label style={LABEL_STYLE}>
                Source Name
                <input
                  type="text"
                  required
                  placeholder="Senate Housing Committee"
                  value={textSourceName}
                  onChange={(e) => setTextSourceName(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Source Date
                <input
                  type="date"
                  value={textDate}
                  onChange={(e) => setTextDate(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: "12px",
              }}
            >
              <label style={LABEL_STYLE}>
                Source URL (required for third-party excerpts)
                <input
                  type="url"
                  placeholder="https://…"
                  value={textSourceUrl}
                  onChange={(e) => setTextSourceUrl(e.target.value)}
                  style={INPUT_STYLE}
                />
              </label>
              <label style={LABEL_STYLE}>
                Content Rights
                <select
                  value={textRights}
                  onChange={(e) => setTextRights(e.target.value as ContentRights)}
                  style={INPUT_STYLE}
                >
                  <option value="public_record">Public record</option>
                  <option value="owned">Owned text</option>
                  <option value="transcript">Transcript</option>
                  <option value="third_party_excerpt">
                    Third-party excerpt (≤ 1,500 chars)
                  </option>
                </select>
              </label>
            </div>
            <label style={LABEL_STYLE}>
              Primary-Source Text{" "}
              {textRights === "third_party_excerpt" && (
                <span>
                  ({textBody.length}/{FAIR_USE_LIMITS.maxExcerptChars} chars)
                </span>
              )}
              <textarea
                rows={4}
                required
                placeholder="Paste verbatim primary-source text…"
                value={textBody}
                onChange={(e) => setTextBody(e.target.value)}
                style={INPUT_STYLE}
              />
            </label>
          </>
        )}

        {error && (
          <div
            role="alert"
            style={{
              padding: "10px 12px",
              borderRadius: "8px",
              background: "var(--diff-removed-bg)",
              color: "var(--diff-removed-fg)",
              fontSize: "13px",
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? "Capturing…" : "Capture to Inbox"}
          </Button>
        </div>
      </form>

      {/* Immediate capture verification preview (URL extraction / G2 transcript / FIX #2 book crop) */}
      {lastResult && (
        <div
          data-testid="capture-result-preview"
          style={{
            marginTop: "16px",
            paddingTop: "14px",
            borderTop: "1px solid var(--line)",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <Badge variant="added">Captured to Inbox</Badge>
            <strong style={{ fontSize: "14px" }}>{lastResult.entry.title}</strong>
            <span style={{ fontSize: "12.5px", color: "var(--ink-muted)" }}>
              {lastResult.entry.source_name}
              {lastResult.entry.source_date ? ` · ${lastResult.entry.source_date}` : ""}
            </span>
          </div>

          <VoiceBlock
            voice="source"
            label="Extracted Primary Source"
            quoteScale="preview"
          >
            {lastResult.version.body}
          </VoiceBlock>

          {transcriptSegments.length > 0 && (
            <div data-testid="captured-transcript-segments">
              <div
                style={{
                  fontSize: "11px",
                  fontWeight: 700,
                  letterSpacing: "0.12em",
                  textTransform: "uppercase",
                  color: "var(--ink-muted)",
                  marginBottom: "6px",
                }}
              >
                Timestamped Transcript ({transcriptSegments.length} segments)
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                {transcriptSegments.map((seg, idx) => (
                  <div
                    key={`seg-${idx}`}
                    style={{
                      fontSize: "13px",
                      display: "flex",
                      gap: "10px",
                      padding: "4px 8px",
                      borderRadius: "6px",
                      background: "var(--surface-0)",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--font-mono)",
                        fontSize: "11.5px",
                        color: "var(--ink-muted)",
                        flexShrink: 0,
                      }}
                    >
                      {seg.start.toFixed(1)}s–{seg.end.toFixed(1)}s
                    </span>
                    <strong>{seg.speaker}:</strong>
                    <span>{seg.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
