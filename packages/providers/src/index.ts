import type { AudioChunk } from "@common-thread/schema";
import {
  LocalTranscriptionProvider,
  createTranscriptionProvider,
  type TranscriptionProvider,
} from "./transcription.js";
import {
  SafeLinkExtractorProvider,
  type LinkExtractorProvider,
} from "./link-extractor.js";
import {
  LocalBookPhotoExtractorProvider,
  type BookPhotoExtractorProvider,
  type BookPhotoOcrProvider,
} from "./book-photo.js";
import {
  LocalFileStorageProvider,
  MemoryStorageProvider,
  createStorageProvider,
  type StorageProvider,
} from "./storage.js";
import {
  MemoryEmailProvider,
  createEmailProvider,
  type EmailProvider,
} from "./email.js";

export * from "./transcription.js";
export * from "./link-extractor.js";
export * from "./book-photo.js";
export * from "./storage.js";
export * from "./email.js";

export interface EmbeddingProvider {
  embed(texts: string[]): Promise<number[][]>;
}

export interface TtsProvider {
  synthesize(input: {
    chunks: AudioChunk[];
    voiceSet: string;
  }): Promise<{ storage_key: string; duration_s: number; mime: string }>;
}

export interface BillingProvider {
  createCheckoutSession(input: {
    spaceId: string;
    plan: "pro" | "team" | "organization";
    returnUrl: string;
  }): Promise<{ url: string; sessionId: string }>;
  createPortalSession(input: {
    spaceId: string;
    returnUrl: string;
  }): Promise<{ url: string }>;
}

export interface ProviderRegistry {
  embeddings: EmbeddingProvider;
  tts: TtsProvider;
  bookOcr: BookPhotoOcrProvider;
  bookPhoto: BookPhotoExtractorProvider;
  transcription: TranscriptionProvider;
  linkExtractor: LinkExtractorProvider;
  storage: StorageProvider;
  email: EmailProvider;
  billing: BillingProvider;
}

export interface LocalDevProviderOptions {
  mediaDir?: string;
  useMemoryStorage?: boolean;
  logEmailToConsole?: boolean;
}

/**
 * Deterministic zero-network local/dev provider bundle so the entire stack
 * runs cleanly offline and in Playwright E2E tests without API keys.
 */
export function createLocalDevProviders(
  options: LocalDevProviderOptions = {}
): ProviderRegistry {
  const bookPhoto = new LocalBookPhotoExtractorProvider();
  const transcription = new LocalTranscriptionProvider();
  const linkExtractor = new SafeLinkExtractorProvider();
  const storage = options.useMemoryStorage
    ? new MemoryStorageProvider()
    : new LocalFileStorageProvider({
        baseDir: options.mediaDir ?? ".data/media",
      });
  const email = new MemoryEmailProvider({
    logToConsole: options.logEmailToConsole ?? false,
  });

  return {
    embeddings: {
      async embed(texts) {
        return texts.map((text) => {
          const vec = new Array<number>(16).fill(0);
          for (let i = 0; i < text.length; i++) {
            const idx = i % vec.length;
            vec[idx] = (vec[idx] ?? 0) + ((text.charCodeAt(i) % 31) - 15) / 100;
          }
          return vec;
        });
      },
    },
    tts: {
      async synthesize({ chunks, voiceSet }) {
        const lastEnd = chunks[chunks.length - 1]?.end_s ?? 1;
        return {
          storage_key: `audio/local/${voiceSet}-${Date.now()}.wav`,
          duration_s: lastEnd,
          mime: "audio/wav",
        };
      },
    },
    bookOcr: bookPhoto,
    bookPhoto,
    transcription,
    linkExtractor,
    storage,
    email,
    billing: {
      async createCheckoutSession({ spaceId, plan, returnUrl }) {
        return {
          sessionId: `cs_local_${spaceId}_${plan}`,
          url: `${returnUrl}?billing=checkout_mock&plan=${plan}`,
        };
      },
      async createPortalSession({ returnUrl }) {
        return { url: `${returnUrl}?billing=portal_mock` };
      },
    },
  };
}

/**
 * Builds a ProviderRegistry configured from environment variables,
 * automatically falling back to deterministic local dev providers when keys are unset.
 */
export function createProvidersFromEnv(
  env: Record<string, string | undefined> = process.env
): ProviderRegistry {
  const base = createLocalDevProviders();
  return {
    ...base,
    transcription: createTranscriptionProvider(env),
    storage: createStorageProvider(env),
    email: createEmailProvider(env),
  };
}
