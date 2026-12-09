import type { ToneCue, VoiceProfile } from "./types.js";

export const DEFAULT_SAMPLE_RATE = 22050;
const CHANNELS = 1;
const BITS_PER_SAMPLE = 16;

interface VoiceAcousticProfile {
  baseFreqHz: number;
  harmonic2: number;
  harmonic3: number;
  syllableRateHz: number;
  amplitude: number;
}

const VOICE_PROFILES: Record<VoiceProfile, VoiceAcousticProfile> = {
  // Voice A: warm baritone-tenor primary-source voice
  voice_a_source: {
    baseFreqHz: 162,
    harmonic2: 0.42,
    harmonic3: 0.18,
    syllableRateHz: 4.2,
    amplitude: 0.34,
  },
  // Voice B: crisp editorial mid-range author voice
  voice_b_author: {
    baseFreqHz: 224,
    harmonic2: 0.36,
    harmonic3: 0.14,
    syllableRateHz: 4.8,
    amplitude: 0.32,
  },
  // Voice B short: slightly brighter concise heading voice
  voice_b_heading: {
    baseFreqHz: 242,
    harmonic2: 0.3,
    harmonic3: 0.12,
    syllableRateHz: 5.2,
    amplitude: 0.28,
  },
  // Voice C: distinct resonant reply-flag voice
  voice_c_reply_flag: {
    baseFreqHz: 194,
    harmonic2: 0.48,
    harmonic3: 0.22,
    syllableRateHz: 4.5,
    amplitude: 0.33,
  },
};

function appendChime(
  samples: number[],
  frequencies: number[],
  noteDurationS: number,
  sampleRate: number,
  amplitude: number = 0.24
): void {
  const noteSamples = Math.floor(noteDurationS * sampleRate);
  for (const freq of frequencies) {
    for (let i = 0; i < noteSamples; i++) {
      const t = i / sampleRate;
      const env =
        Math.min(1, i / (sampleRate * 0.01)) * Math.exp(-t * 14);
      const val =
        amplitude *
        env *
        (Math.sin(2 * Math.PI * freq * t) +
          0.25 * Math.sin(2 * Math.PI * freq * 2 * t));
      samples.push(val);
    }
  }
}

function appendSilence(
  samples: number[],
  durationS: number,
  sampleRate: number
): void {
  const count = Math.floor(durationS * sampleRate);
  for (let i = 0; i < count; i++) {
    samples.push(0);
  }
}

/**
 * Generates deterministic, real audible 16-bit PCM speech-like cadence samples
 * with distinct acoustic profiles per voice and crisp subtle chimes around source quotes.
 */
export function synthesizePcmSamples(input: {
  text: string;
  voiceProfile: VoiceProfile;
  toneCue: ToneCue;
  sampleRate?: number;
  maxBodySeconds?: number;
}): { pcm: Int16Array; sampleRate: number; duration_s: number } {
  const sampleRate = input.sampleRate ?? DEFAULT_SAMPLE_RATE;
  const profile = VOICE_PROFILES[input.voiceProfile];
  const samples: number[] = [];

  // Opening chime for source quotes (rising C5 -> E5 bell) or markers
  if (input.toneCue === "quote_start_end") {
    appendChime(samples, [523.25, 659.25], 0.075, sampleRate, 0.22);
    appendSilence(samples, 0.04, sampleRate);
  } else if (input.toneCue === "compare_marker") {
    appendChime(samples, [440, 587.33], 0.065, sampleRate, 0.2);
    appendSilence(samples, 0.03, sampleRate);
  } else if (input.toneCue === "reply_flag_intro") {
    appendChime(samples, [392, 523.25], 0.07, sampleRate, 0.22);
    appendSilence(samples, 0.03, sampleRate);
  }

  // Deterministic prosody driven by words in text
  const words = input.text.trim().split(/\s+/).filter(Boolean);
  const maxBodyS = input.maxBodySeconds ?? 2.2;
  const rawBodyS = Math.max(0.35, Math.min(maxBodyS, words.length * 0.085));
  const bodySamples = Math.floor(rawBodyS * sampleRate);

  // Seed slight pitch contour from text characters
  let hash = 0;
  for (let i = 0; i < input.text.length; i++) {
    hash = ((hash << 5) - hash + input.text.charCodeAt(i)) | 0;
  }
  const pitchOffset = ((Math.abs(hash) % 15) - 7) * 0.8;

  let phase1 = 0;
  let phase2 = 0;
  let phase3 = 0;

  for (let i = 0; i < bodySamples; i++) {
    const t = i / sampleRate;
    const progress = i / Math.max(1, bodySamples);

    // Gentle word/syllable amplitude envelope with natural phrasing dips
    const syllableWave = 0.55 + 0.45 * Math.sin(2 * Math.PI * profile.syllableRateHz * t);
    const fadeIn = Math.min(1, i / (sampleRate * 0.025));
    const fadeOut = Math.min(1, (bodySamples - i) / (sampleRate * 0.04));
    const envelope = Math.max(0, syllableWave) * fadeIn * fadeOut;

    // Natural intonation arc (slight rise then gentle cadence fall at end)
    const intonation =
      1 +
      0.06 * Math.sin(2 * Math.PI * 0.9 * t) -
      0.08 * progress;
    const freq = (profile.baseFreqHz + pitchOffset) * intonation;

    phase1 += (2 * Math.PI * freq) / sampleRate;
    phase2 += (2 * Math.PI * freq * 2) / sampleRate;
    phase3 += (2 * Math.PI * freq * 3) / sampleRate;

    const sample =
      profile.amplitude *
      envelope *
      (Math.sin(phase1) +
        profile.harmonic2 * Math.sin(phase2) +
        profile.harmonic3 * Math.sin(phase3));

    samples.push(sample);
  }

  // Closing chime for source quotes (falling E5 -> C5 bell)
  if (input.toneCue === "quote_start_end") {
    appendSilence(samples, 0.04, sampleRate);
    appendChime(samples, [659.25, 523.25], 0.075, sampleRate, 0.22);
  }

  appendSilence(samples, 0.04, sampleRate);

  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    pcm[i] = Math.round(clamped * 32767);
  }

  return {
    pcm,
    sampleRate,
    duration_s: Math.round((pcm.length / sampleRate) * 100) / 100,
  };
}

/**
 * Encodes 16-bit mono PCM samples into a standards-compliant RIFF/WAVE binary buffer.
 */
export function encodePcm16Wav(
  pcm: Int16Array,
  sampleRate: number = DEFAULT_SAMPLE_RATE
): Uint8Array {
  const dataByteLength = pcm.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, CHANNELS, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, (sampleRate * CHANNELS * BITS_PER_SAMPLE) / 8, true); // ByteRate
  view.setUint16(32, (CHANNELS * BITS_PER_SAMPLE) / 8, true); // BlockAlign
  view.setUint16(34, BITS_PER_SAMPLE, true);
  writeAscii(36, "data");
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < pcm.length; i++) {
    view.setInt16(offset, pcm[i] ?? 0, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

export interface WavHeaderInfo {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  dataOffset: number;
  dataByteLength: number;
  duration_s: number;
}

export function parseWavHeader(wav: Uint8Array): WavHeaderInfo | null {
  if (wav.byteLength < 44) return null;
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const riff = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3)
  );
  const wave = String.fromCharCode(
    view.getUint8(8),
    view.getUint8(9),
    view.getUint8(10),
    view.getUint8(11)
  );
  if (riff !== "RIFF" || wave !== "WAVE") return null;

  const channels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const bitsPerSample = view.getUint16(34, true);
  const dataByteLength = view.getUint32(40, true);
  const bytesPerSecond = Math.max(1, (sampleRate * channels * bitsPerSample) / 8);

  return {
    sampleRate,
    channels,
    bitsPerSample,
    dataOffset: 44,
    dataByteLength,
    duration_s: Math.round((dataByteLength / bytesPerSecond) * 100) / 100,
  };
}

/**
 * Stitches multiple 16-bit mono WAV chunk buffers into a single valid WAV buffer.
 */
export function stitchWavBuffers(
  wavBuffers: Uint8Array[],
  fallbackSampleRate: number = DEFAULT_SAMPLE_RATE
): Uint8Array {
  if (wavBuffers.length === 0) {
    return encodePcm16Wav(new Int16Array(0), fallbackSampleRate);
  }
  if (wavBuffers.length === 1) {
    return wavBuffers[0]!;
  }

  const parsed = wavBuffers.map((buf) => ({
    buf,
    info: parseWavHeader(buf),
  }));
  const sampleRate = parsed[0]?.info?.sampleRate ?? fallbackSampleRate;

  let totalDataBytes = 0;
  for (const item of parsed) {
    if (item.info) {
      totalDataBytes += Math.min(
        item.info.dataByteLength,
        item.buf.byteLength - item.info.dataOffset
      );
    }
  }

  const totalSamples = Math.floor(totalDataBytes / 2);
  const merged = new Int16Array(totalSamples);
  let sampleCursor = 0;

  for (const item of parsed) {
    if (!item.info) continue;
    const byteLen = Math.min(
      item.info.dataByteLength,
      item.buf.byteLength - item.info.dataOffset
    );
    const view = new DataView(
      item.buf.buffer,
      item.buf.byteOffset + item.info.dataOffset,
      byteLen
    );
    const count = Math.floor(byteLen / 2);
    for (let i = 0; i < count; i++) {
      merged[sampleCursor++] = view.getInt16(i * 2, true);
    }
  }

  return encodePcm16Wav(merged, sampleRate);
}
