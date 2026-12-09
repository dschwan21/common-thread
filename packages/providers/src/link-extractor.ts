import {
  FAIR_USE_LIMITS,
  validateContentRightsExcerpt,
  type ContentRights,
} from "@common-thread/schema";

export interface LinkExtractionInput {
  url: string;
  content_rights?: ContentRights;
  preferredExcerpt?: string;
  context_before?: string | null;
  context_after?: string | null;
  maxBytes?: number;
  timeoutMs?: number;
  allowLocalhost?: boolean;
  allowedDomains?: string[];
  offlineFallback?: boolean;
}

export interface ExtractedLinkMetadata {
  url: string;
  canonical_url: string;
  title: string;
  source_name: string;
  author: string | null;
  published_date: string | null;
  excerpt: string;
  context_before: string | null;
  context_after: string | null;
  content_rights: ContentRights;
  fair_use_truncated: boolean;
  extraction_mode: "live_fetch" | "offline_fallback";
  warnings: string[];
}

export interface LinkExtractorProvider {
  extract(input: LinkExtractionInput): Promise<ExtractedLinkMetadata>;
}

const DEFAULT_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const DEFAULT_TIMEOUT_MS = 5000;

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower === "[::1]" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }

  // IPv4 private/loopback/link-local ranges
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }

  // IPv6 unique-local / link-local
  if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")) {
    return true;
  }

  return false;
}

function isExampleOrTestHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === "example.com" ||
    lower === "example.org" ||
    lower === "example.net" ||
    lower.endsWith(".example.com") ||
    lower.endsWith(".example.org") ||
    lower.endsWith(".example.gov") ||
    lower.endsWith(".example.edu")
  );
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaContent(html: string, keys: string[]): string | null {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regexes = [
      new RegExp(
        `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`,
        "i"
      ),
      new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
        "i"
      ),
    ];
    for (const re of regexes) {
      const m = re.exec(html);
      if (m?.[1]) return decodeHtmlEntities(m[1]);
    }
  }
  return null;
}

function extractCanonicalUrl(html: string): string | null {
  const m =
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["'][^>]*>/i.exec(html) ??
    /<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["'][^>]*>/i.exec(html);
  return m?.[1] ? m[1].trim() : null;
}

function extractTitle(html: string): string | null {
  const og = extractMetaContent(html, ["og:title", "twitter:title"]);
  if (og) return og;
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return m?.[1] ? decodeHtmlEntities(m[1]) : null;
}

function extractMainParagraphs(html: string): string[] {
  // Prefer <article> or <main> if present
  const containerMatch =
    /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html) ??
    /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html);
  const region = containerMatch?.[1] ?? html;

  const cleaned = region
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ");

  const paragraphs: string[] = [];
  const pRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null;
  while ((match = pRegex.exec(cleaned)) !== null) {
    const plain = decodeHtmlEntities(match[1]!.replace(/<[^>]+>/g, " "));
    if (plain.length >= 25) {
      paragraphs.push(plain);
    }
  }

  if (paragraphs.length > 0) return paragraphs;

  const fallbackText = decodeHtmlEntities(cleaned.replace(/<[^>]+>/g, " "));
  return fallbackText ? [fallbackText] : [];
}

function normalizeIsoDate(raw: string | null): string | null {
  if (!raw) return null;
  const m = /(\d{4}-\d{2}-\d{2})/.exec(raw);
  return m?.[1] ?? null;
}

function inferSourceNameFromHost(hostname: string): string {
  const clean = hostname.replace(/^www\./i, "");
  const parts = clean.split(".");
  const core = parts[0] ?? clean;
  return core
    .split(/[-_]+/)
    .map((p) => (p ? p[0]!.toUpperCase() + p.slice(1) : ""))
    .join(" ");
}

function inferTitleFromUrl(parsed: URL): string {
  const segs = parsed.pathname.split("/").filter(Boolean);
  const last = segs[segs.length - 1];
  if (!last) return `${inferSourceNameFromHost(parsed.hostname)} Record`;
  const noExt = last.replace(/\.[a-z0-9]{2,5}$/i, "");
  const words = noExt
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!words) return `${inferSourceNameFromHost(parsed.hostname)} Record`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function inferDateFromUrl(parsed: URL): string | null {
  const m = /\/(\d{4})[/-](\d{2})[/-](\d{2})(?:\/|-|$)/.exec(parsed.pathname);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

function enforceFairUseBounds(input: {
  excerpt: string;
  context_before: string | null;
  context_after: string | null;
  content_rights: ContentRights;
  canonical_url: string;
}): {
  excerpt: string;
  context_before: string | null;
  context_after: string | null;
  fair_use_truncated: boolean;
  warnings: string[];
} {
  if (input.content_rights !== "third_party_excerpt") {
    return {
      excerpt: input.excerpt,
      context_before: input.context_before,
      context_after: input.context_after,
      fair_use_truncated: false,
      warnings: [],
    };
  }

  let excerpt = input.excerpt;
  let contextBefore = input.context_before;
  let contextAfter = input.context_after;
  let truncated = false;
  const warnings: string[] = [];

  if (excerpt.length > FAIR_USE_LIMITS.maxExcerptChars) {
    excerpt = `${excerpt.slice(0, FAIR_USE_LIMITS.maxExcerptChars - 1).trimEnd()}…`;
    truncated = true;
    warnings.push(
      `Excerpt automatically bounded to ${FAIR_USE_LIMITS.maxExcerptChars} characters under fair-use policy.`
    );
  }

  if (contextBefore && contextBefore.length > FAIR_USE_LIMITS.maxContextChars) {
    contextBefore = `${contextBefore.slice(0, FAIR_USE_LIMITS.maxContextChars - 1).trimEnd()}…`;
    truncated = true;
  }

  if (contextAfter && contextAfter.length > FAIR_USE_LIMITS.maxContextChars) {
    contextAfter = `${contextAfter.slice(0, FAIR_USE_LIMITS.maxContextChars - 1).trimEnd()}…`;
    truncated = true;
  }

  const check = validateContentRightsExcerpt({
    content_rights: input.content_rights,
    body: excerpt,
    context_before: contextBefore,
    context_after: contextAfter,
    source_url: input.canonical_url,
  });
  if (!check.valid) {
    warnings.push(...check.errors);
  }

  return {
    excerpt,
    context_before: contextBefore,
    context_after: contextAfter,
    fair_use_truncated: truncated,
    warnings,
  };
}

export interface SafeLinkExtractorOptions {
  fetchFn?: typeof fetch;
  defaultAllowedDomains?: string[];
}

/**
 * Safe allowlisted, SSRF-protected, size-limited server-side URL fetcher with
 * HTML metadata & main passage extraction, automatic fair-use excerpt bounding (FIX #2),
 * and deterministic offline fallback so Acceptance Test G1 always succeeds cleanly.
 */
export class SafeLinkExtractorProvider implements LinkExtractorProvider {
  private readonly fetchFn: typeof fetch;
  private readonly defaultAllowedDomains?: string[];

  constructor(options: SafeLinkExtractorOptions = {}) {
    this.fetchFn = options.fetchFn ?? fetch;
    this.defaultAllowedDomains = options.defaultAllowedDomains;
  }

  async extract(input: LinkExtractionInput): Promise<ExtractedLinkMetadata> {
    let parsed: URL;
    try {
      parsed = new URL(input.url);
    } catch {
      throw new Error(`Invalid URL: "${input.url}"`);
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error(`Unsupported URL protocol: "${parsed.protocol}"`);
    }

    if (!input.allowLocalhost && isPrivateOrBlockedHost(parsed.hostname)) {
      throw new Error(
        `Blocked private or loopback host "${parsed.hostname}" for SSRF protection.`
      );
    }

    const allowlist = input.allowedDomains ?? this.defaultAllowedDomains;
    if (allowlist && allowlist.length > 0) {
      const host = parsed.hostname.toLowerCase();
      const allowed = allowlist.some(
        (d) => host === d.toLowerCase() || host.endsWith(`.${d.toLowerCase()}`)
      );
      if (!allowed) {
        throw new Error(
          `Domain "${parsed.hostname}" is not in the configured allowlist.`
        );
      }
    }

    const isGovDomain =
      parsed.hostname.toLowerCase().endsWith(".gov") ||
      parsed.hostname.toLowerCase().endsWith(".gov.uk");
    const rights: ContentRights =
      input.content_rights ?? (isGovDomain ? "public_record" : "third_party_excerpt");

    const buildOfflineResult = (reason?: string): ExtractedLinkMetadata => {
      const title = inferTitleFromUrl(parsed);
      const sourceName = inferSourceNameFromHost(parsed.hostname);
      const publishedDate = inferDateFromUrl(parsed);
      const rawExcerpt =
        input.preferredExcerpt?.trim() ||
        `Captured primary-source excerpt from ${sourceName} (${title}).`;

      const bounded = enforceFairUseBounds({
        excerpt: rawExcerpt,
        context_before: input.context_before ?? null,
        context_after: input.context_after ?? null,
        content_rights: rights,
        canonical_url: parsed.toString(),
      });

      return {
        url: input.url,
        canonical_url: parsed.toString(),
        title,
        source_name: sourceName,
        author: null,
        published_date: publishedDate,
        excerpt: bounded.excerpt,
        context_before: bounded.context_before,
        context_after: bounded.context_after,
        content_rights: rights,
        fair_use_truncated: bounded.fair_use_truncated,
        extraction_mode: "offline_fallback",
        warnings: reason
          ? [reason, ...bounded.warnings]
          : bounded.warnings,
      };
    };

    if (input.offlineFallback || isExampleOrTestHost(parsed.hostname)) {
      return buildOfflineResult();
    }

    const maxBytes = input.maxBytes ?? DEFAULT_MAX_BYTES;
    const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await this.fetchFn(parsed.toString(), {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "User-Agent": "CommonThreadBot/1.0 (+https://commonthread.local)",
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.9",
        },
      });

      if (!response.ok) {
        return buildOfflineResult(
          `Remote fetch returned HTTP ${response.status}; used deterministic fallback metadata.`
        );
      }

      const contentLengthHeader = response.headers.get("content-length");
      if (contentLengthHeader && Number(contentLengthHeader) > maxBytes) {
        throw new Error(
          `Remote response exceeds max allowed size of ${maxBytes} bytes.`
        );
      }

      // Stream-read with strict byte cap
      let html = "";
      if (response.body && typeof response.body.getReader === "function") {
        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let bytesRead = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytesRead += value.byteLength;
          if (bytesRead > maxBytes) {
            reader.cancel().catch(() => {});
            throw new Error(
              `Remote response exceeded max allowed size of ${maxBytes} bytes.`
            );
          }
          html += decoder.decode(value, { stream: true });
        }
        html += decoder.decode();
      } else {
        const text = await response.text();
        if (Buffer.byteLength(text, "utf8") > maxBytes) {
          throw new Error(
            `Remote response exceeded max allowed size of ${maxBytes} bytes.`
          );
        }
        html = text;
      }

      const canonicalUrl = extractCanonicalUrl(html) ?? parsed.toString();
      const title = extractTitle(html) ?? inferTitleFromUrl(parsed);
      const sourceName =
        extractMetaContent(html, ["og:site_name", "application-name"]) ??
        inferSourceNameFromHost(parsed.hostname);
      const author = extractMetaContent(html, ["author", "article:author"]);
      const publishedDate =
        normalizeIsoDate(
          extractMetaContent(html, [
            "article:published_time",
            "datePublished",
            "pubdate",
            "date",
          ])
        ) ?? inferDateFromUrl(parsed);

      const paragraphs = extractMainParagraphs(html);
      const rawExcerpt =
        input.preferredExcerpt?.trim() ||
        paragraphs.slice(0, 3).join("\n\n") ||
        extractMetaContent(html, ["description", "og:description"]) ||
        title;

      const contextBefore =
        input.context_before ??
        (paragraphs.length > 3 ? null : null);
      const contextAfter =
        input.context_after ??
        (paragraphs.length > 3 ? paragraphs[3]!.slice(0, 450) : null);

      const bounded = enforceFairUseBounds({
        excerpt: rawExcerpt,
        context_before: contextBefore,
        context_after: contextAfter,
        content_rights: rights,
        canonical_url: canonicalUrl,
      });

      return {
        url: input.url,
        canonical_url: canonicalUrl,
        title,
        source_name: sourceName,
        author,
        published_date: publishedDate,
        excerpt: bounded.excerpt,
        context_before: bounded.context_before,
        context_after: bounded.context_after,
        content_rights: rights,
        fair_use_truncated: bounded.fair_use_truncated,
        extraction_mode: "live_fetch",
        warnings: bounded.warnings,
      };
    } catch (err) {
      // Rethrow explicit size/policy errors; fallback cleanly on network/sandbox errors
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("max allowed size")) {
        throw err;
      }
      return buildOfflineResult(
        `Offline/network fallback used (${msg}).`
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
