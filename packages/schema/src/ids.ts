import { z } from "zod";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const UUID_V7_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const uuidSchema = z
  .string()
  .regex(UUID_REGEX, "Expected a valid UUID string");

export const uuidV7Schema = z
  .string()
  .regex(UUID_V7_REGEX, "Expected a valid UUIDv7 string");

export const isoDateTimeSchema = z
  .string()
  .datetime({ offset: true })
  .or(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/));

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD date string");

let lastTimestampMs = 0;
let sequenceCounter = 0;

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
  for (let i = 0; i < length; i++) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

function bytesToUuid(bytes: Uint8Array): string {
  const hex: string[] = [];
  for (let i = 0; i < bytes.length; i++) {
    hex.push((bytes[i] ?? 0).toString(16).padStart(2, "0"));
  }
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10, 16).join(""),
  ].join("-");
}

/**
 * Generates a RFC 9562 compliant UUIDv7 (48-bit millisecond Unix timestamp +
 * 12-bit monotonic sub-millisecond counter + 62 bits of randomness).
 */
export function generateUuidV7(timestampMs: number = Date.now()): string {
  let ms = Math.max(0, Math.floor(timestampMs));
  if (ms === lastTimestampMs) {
    sequenceCounter = (sequenceCounter + 1) & 0x0fff;
    if (sequenceCounter === 0) {
      ms += 1;
    }
  } else if (ms < lastTimestampMs) {
    ms = lastTimestampMs;
    sequenceCounter = (sequenceCounter + 1) & 0x0fff;
  } else {
    sequenceCounter = 0;
  }
  lastTimestampMs = ms;

  const bytes = new Uint8Array(16);
  const rand = randomBytes(8);

  // 48-bit big-endian unix_ts_ms
  bytes[0] = Math.floor(ms / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(ms / 2 ** 32) & 0xff;
  bytes[2] = Math.floor(ms / 2 ** 24) & 0xff;
  bytes[3] = Math.floor(ms / 2 ** 16) & 0xff;
  bytes[4] = Math.floor(ms / 2 ** 8) & 0xff;
  bytes[5] = ms & 0xff;

  // version 7 (0111) + 12-bit sequence
  bytes[6] = 0x70 | ((sequenceCounter >> 8) & 0x0f);
  bytes[7] = sequenceCounter & 0xff;

  // variant 10xx + 62 bits random
  bytes[8] = 0x80 | ((rand[0] ?? 0) & 0x3f);
  bytes[9] = rand[1] ?? 0;
  bytes[10] = rand[2] ?? 0;
  bytes[11] = rand[3] ?? 0;
  bytes[12] = rand[4] ?? 0;
  bytes[13] = rand[5] ?? 0;
  bytes[14] = rand[6] ?? 0;
  bytes[15] = rand[7] ?? 0;

  return bytesToUuid(bytes);
}

/**
 * Generates a deterministic RFC 9562 UUIDv7 from a timestamp and seed string.
 * Ideal for reproducible seeded fixtures and tests.
 */
export function deterministicUuidV7(
  seed: string,
  timestampMs: number = Date.UTC(2025, 0, 1, 0, 0, 0)
): string {
  // FNV-1a style 64-bit mixing into 8 deterministic bytes
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const seq = (h1 >>> 0) & 0x0fff;
  const ms = Math.max(0, Math.floor(timestampMs));
  const bytes = new Uint8Array(16);

  bytes[0] = Math.floor(ms / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(ms / 2 ** 32) & 0xff;
  bytes[2] = Math.floor(ms / 2 ** 24) & 0xff;
  bytes[3] = Math.floor(ms / 2 ** 16) & 0xff;
  bytes[4] = Math.floor(ms / 2 ** 8) & 0xff;
  bytes[5] = ms & 0xff;

  bytes[6] = 0x70 | ((seq >> 8) & 0x0f);
  bytes[7] = seq & 0xff;

  bytes[8] = 0x80 | ((h1 >>> 24) & 0x3f);
  bytes[9] = (h1 >>> 16) & 0xff;
  bytes[10] = (h1 >>> 8) & 0xff;
  bytes[11] = h1 & 0xff;
  bytes[12] = (h2 >>> 24) & 0xff;
  bytes[13] = (h2 >>> 16) & 0xff;
  bytes[14] = (h2 >>> 8) & 0xff;
  bytes[15] = h2 & 0xff;

  return bytesToUuid(bytes);
}

export function isUuidV7(value: string): boolean {
  return UUID_V7_REGEX.test(value);
}
