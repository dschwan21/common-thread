import type { AudioChunk } from "@common-thread/schema";

/**
 * Generates a valid, playable 16-bit PCM mono WAV buffer for an audio chunk.
 * Uses distinct acoustic pitch profiles per voice ("source", "author", "narrator")
 * plus a soft chime cue before/after "source" quotes (Section 8).
 */
export function synthesizeChunkWav(chunk: AudioChunk): Buffer {
  const sampleRate = 16000;
  // Cap synthetic preview duration between 0.6s and 2.2s so browser playback is crisp & fast
  const rawDur = Math.max(0.6, chunk.end_s - chunk.start_s);
  const durationS = Math.min(2.2, Math.max(0.6, rawDur * 0.2));
  const numSamples = Math.floor(sampleRate * durationS);
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  // RIFF/WAVE header
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buffer.writeUInt16LE(2, 32); // block align
  buffer.writeUInt16LE(16, 34); // bits per sample
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);

  const baseFreq =
    chunk.voice === "source" ? 261.63 : chunk.voice === "author" ? 329.63 : 392.0;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const progress = i / numSamples;
    const env = Math.sin(Math.PI * progress);

    // Subtle chime at start and end of source quotes
    let sample = 0;
    if (chunk.voice === "source" && (t < 0.09 || durationS - t < 0.09)) {
      sample = Math.sin(2 * Math.PI * 659.25 * t) * 0.18 * env;
    } else {
      // Gentle syllable-like amplitude cadence
      const cadence = 0.55 + 0.45 * Math.sin(2 * Math.PI * 4.5 * t);
      sample =
        (Math.sin(2 * Math.PI * baseFreq * t) * 0.16 +
          Math.sin(2 * Math.PI * baseFreq * 1.5 * t) * 0.06) *
        env *
        cadence;
    }

    const pcm = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
    buffer.writeInt16LE(pcm, 44 + i * 2);
  }

  return buffer;
}
