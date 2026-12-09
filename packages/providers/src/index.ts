import type { AudioChunk, CropBox, TranscriptSegment } from "@common-thread/schema";

export interface EmbeddingProvider {
  embed(texts: string[]): Promise<number[][]>;
}

export interface TtsProvider {
  synthesize(input: {
    chunks: AudioChunk[];
    voiceSet: string;
  }): Promise<{ storage_key: string; duration_s: number; mime: string }>;
}

export interface BookPhotoOcrProvider {
  extractQuote(input: {
    storage_key: string;
    crop_box: CropBox;
  }): Promise<{ text: string; confidence: number }>;
}

export interface TranscriptionProvider {
  transcribe(input: {
    storage_key: string;
    mime: string;
  }): Promise<TranscriptSegment[]>;
}

export interface EmailProvider {
  sendMagicLink(input: { email: string; url: string; token: string }): Promise<void>;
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
  transcription: TranscriptionProvider;
  email: EmailProvider;
  billing: BillingProvider;
}

/**
 * Deterministic zero-network local/dev provider bundle so the entire stack
 * runs cleanly offline and in Playwright E2E tests without API keys.
 */
export function createLocalDevProviders(): ProviderRegistry {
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
    bookOcr: {
      async extractQuote({ storage_key, crop_box }) {
        return {
          text: `[Verified book excerpt from ${storage_key} page ${crop_box.page_number ?? "?"}]`,
          confidence: 0.96,
        };
      },
    },
    transcription: {
      async transcribe({ storage_key }) {
        return [
          {
            start: 0,
            end: 5,
            speaker: "Speaker 1",
            text: `Transcript segment for ${storage_key}`,
          },
        ];
      },
    },
    email: {
      async sendMagicLink() {
        // Logged by API layer in dev mode
      },
    },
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
