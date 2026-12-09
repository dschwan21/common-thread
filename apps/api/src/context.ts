import { createHash, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type {
  ActorContext,
  CommonThreadRepository,
} from "@common-thread/schema";
import {
  createLocalDevProviders,
  type ProviderRegistry,
} from "@common-thread/providers";
import {
  AudioChunkCache,
  createTtsProvider,
  type TtsProvider as AudioTtsProvider,
} from "@common-thread/audio";

export const SESSION_COOKIE_NAME = "ct_session";

export interface SessionRecord {
  token: string;
  userId: string;
  createdAt: string;
}

export interface MagicLinkRecord {
  token: string;
  email: string;
  redirectTo?: string;
  expiresAt: number;
}

export interface CachedIdempotentResponse {
  statusCode: number;
  body: unknown;
}

export interface ApiContext {
  repo: CommonThreadRepository;
  providers: ProviderRegistry;
  sessions: Map<string, SessionRecord>;
  magicLinks: Map<string, MagicLinkRecord>;
  idempotencyCache: Map<string, CachedIdempotentResponse>;
  /** key: `${userId ?? 'anon'}:${hubId}` -> Record<subjectId, foldedBoolean> */
  foldState: Map<string, Record<string, boolean>>;
  /** key: `${audioId}:${chunkIdx}` -> WAV Buffer */
  audioChunkBuffers: Map<string, Buffer>;
  /** Granular entry-level chunk cache from @common-thread/audio */
  audioCache: AudioChunkCache;
  /** Playable WAV TTS provider from @common-thread/audio */
  audioTts: AudioTtsProvider;
  /** key: storage_key -> { bytes, mime } */
  mediaBlobs: Map<string, { bytes: Buffer; mime: string }>;
  /** Invalidated audio target keys when an entry changes */
  invalidatedAudioTargets: Set<string>;
}

export function createApiContext(
  repo: CommonThreadRepository,
  providers: ProviderRegistry = createLocalDevProviders({ useMemoryStorage: true })
): ApiContext {
  return {
    repo,
    providers,
    sessions: new Map(),
    magicLinks: new Map(),
    idempotencyCache: new Map(),
    foldState: new Map(),
    audioChunkBuffers: new Map(),
    audioCache: new AudioChunkCache(),
    audioTts: createTtsProvider(process.env),
    mediaBlobs: new Map(),
    invalidatedAudioTargets: new Set(),
  };
}

export function generateOpaqueToken(bytes: number = 24): string {
  return randomBytes(bytes).toString("hex");
}

export function resolveActor(ctx: ApiContext, req: FastifyRequest): ActorContext {
  let token: string | undefined;

  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice(7).trim();
  }

  if (!token && req.cookies && typeof req.cookies[SESSION_COOKIE_NAME] === "string") {
    token = req.cookies[SESSION_COOKIE_NAME];
  }

  if (!token) {
    return { userId: null };
  }

  const session = ctx.sessions.get(token);
  if (!session) {
    return { userId: null };
  }
  return { userId: session.userId };
}

export function setSessionCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(SESSION_COOKIE_NAME, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE_NAME, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
  });
}

export function computeEtag(payload: unknown): string {
  const hash = createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 24);
  return `"${hash}"`;
}

export function sendWithEtag(
  req: FastifyRequest,
  reply: FastifyReply,
  payload: unknown,
  isPublic: boolean
) {
  if (isPublic) {
    const etag = computeEtag(payload);
    reply.header("ETag", etag);
    reply.header("Cache-Control", "public, max-age=30, must-revalidate");
    const ifNoneMatch = req.headers["if-none-match"];
    if (typeof ifNoneMatch === "string" && ifNoneMatch.trim() === etag) {
      return reply.status(304).send();
    }
  } else {
    reply.header("Cache-Control", "private, no-store");
  }
  return reply.send(payload);
}

export async function withIdempotency<T>(
  ctx: ApiContext,
  req: FastifyRequest,
  reply: FastifyReply,
  execute: () => Promise<{ statusCode: number; body: T }>
) {
  const rawKey = req.headers["idempotency-key"];
  const key =
    typeof rawKey === "string" && rawKey.trim().length > 0
      ? `${req.method}:${req.url}:${rawKey.trim()}`
      : null;

  if (key) {
    const cached = ctx.idempotencyCache.get(key);
    if (cached) {
      reply.header("Idempotency-Replayed", "true");
      return reply.status(cached.statusCode).send(cached.body);
    }
  }

  const result = await execute();
  if (key) {
    ctx.idempotencyCache.set(key, result);
  }
  return reply.status(result.statusCode).send(result.body);
}
