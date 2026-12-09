import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, extname, resolve, sep } from "node:path";

export interface StoredObject {
  key: string;
  data: Uint8Array;
  contentType: string;
  checksum: string;
  size: number;
}

export interface StoragePutResult {
  key: string;
  checksum: string;
  size: number;
  contentType: string;
  url: string;
}

export interface StorageProvider {
  readonly name: string;
  put(
    key: string,
    data: Uint8Array | Buffer | string,
    contentType?: string
  ): Promise<StoragePutResult>;
  get(key: string): Promise<StoredObject | null>;
  exists(key: string): Promise<boolean>;
  delete(key: string): Promise<boolean>;
  getUrl(key: string): string;
}

function toUint8Array(data: Uint8Array | Buffer | string): Uint8Array {
  if (typeof data === "string") {
    return new TextEncoder().encode(data);
  }
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

function sha256Checksum(data: Uint8Array): string {
  return `sha256:${createHash("sha256").update(data).digest("hex")}`;
}

function inferMimeFromKey(key: string): string {
  const ext = extname(key).toLowerCase();
  switch (ext) {
    case ".wav":
      return "audio/wav";
    case ".mp3":
      return "audio/mpeg";
    case ".mp4":
      return "video/mp4";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".pdf":
      return "application/pdf";
    case ".json":
      return "application/json";
    case ".txt":
    case ".md":
      return "text/plain";
    default:
      return "application/octet-stream";
  }
}

function sanitizeStorageKey(key: string): string {
  const normalized = key.replace(/^\/+/, "").replace(/\\/g, "/");
  if (!normalized || normalized.includes("..")) {
    throw new Error(`Invalid storage key: "${key}"`);
  }
  return normalized;
}

/**
 * Local filesystem storage provider defaulting to `.data/media`.
 * Safe against path traversal and computes SHA-256 checksums automatically.
 */
export class LocalFileStorageProvider implements StorageProvider {
  readonly name = "local-fs";
  readonly baseDir: string;
  private readonly publicUrlPrefix: string;

  constructor(options: { baseDir?: string; publicUrlPrefix?: string } = {}) {
    this.baseDir = resolve(options.baseDir ?? ".data/media");
    this.publicUrlPrefix = options.publicUrlPrefix ?? "/media";
  }

  private resolveSafePath(key: string): { cleanKey: string; fullPath: string } {
    const cleanKey = sanitizeStorageKey(key);
    const fullPath = resolve(this.baseDir, cleanKey);
    if (fullPath !== this.baseDir && !fullPath.startsWith(`${this.baseDir}${sep}`)) {
      throw new Error(`Storage key escapes base directory: "${key}"`);
    }
    return { cleanKey, fullPath };
  }

  async put(
    key: string,
    data: Uint8Array | Buffer | string,
    contentType?: string
  ): Promise<StoragePutResult> {
    const { cleanKey, fullPath } = this.resolveSafePath(key);
    const bytes = toUint8Array(data);
    const mime = contentType ?? inferMimeFromKey(cleanKey);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, bytes);

    return {
      key: cleanKey,
      checksum: sha256Checksum(bytes),
      size: bytes.byteLength,
      contentType: mime,
      url: this.getUrl(cleanKey),
    };
  }

  async get(key: string): Promise<StoredObject | null> {
    const { cleanKey, fullPath } = this.resolveSafePath(key);
    if (!existsSync(fullPath)) return null;
    const buf = readFileSync(fullPath);
    const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    return {
      key: cleanKey,
      data: bytes,
      contentType: inferMimeFromKey(cleanKey),
      checksum: sha256Checksum(bytes),
      size: bytes.byteLength,
    };
  }

  async exists(key: string): Promise<boolean> {
    const { fullPath } = this.resolveSafePath(key);
    return existsSync(fullPath);
  }

  async delete(key: string): Promise<boolean> {
    const { fullPath } = this.resolveSafePath(key);
    if (!existsSync(fullPath)) return false;
    unlinkSync(fullPath);
    return true;
  }

  getUrl(key: string): string {
    const cleanKey = sanitizeStorageKey(key);
    return `${this.publicUrlPrefix.replace(/\/$/, "")}/${cleanKey}`;
  }
}

/**
 * In-memory StorageProvider for fast unit tests and ephemeral dev runs.
 */
export class MemoryStorageProvider implements StorageProvider {
  readonly name = "memory";
  private readonly objects = new Map<string, StoredObject>();

  async put(
    key: string,
    data: Uint8Array | Buffer | string,
    contentType?: string
  ): Promise<StoragePutResult> {
    const cleanKey = sanitizeStorageKey(key);
    const bytes = toUint8Array(data);
    const mime = contentType ?? inferMimeFromKey(cleanKey);
    const checksum = sha256Checksum(bytes);
    this.objects.set(cleanKey, {
      key: cleanKey,
      data: bytes,
      contentType: mime,
      checksum,
      size: bytes.byteLength,
    });
    return {
      key: cleanKey,
      checksum,
      size: bytes.byteLength,
      contentType: mime,
      url: this.getUrl(cleanKey),
    };
  }

  async get(key: string): Promise<StoredObject | null> {
    const cleanKey = sanitizeStorageKey(key);
    return this.objects.get(cleanKey) ?? null;
  }

  async exists(key: string): Promise<boolean> {
    const cleanKey = sanitizeStorageKey(key);
    return this.objects.has(cleanKey);
  }

  async delete(key: string): Promise<boolean> {
    const cleanKey = sanitizeStorageKey(key);
    return this.objects.delete(cleanKey);
  }

  getUrl(key: string): string {
    const cleanKey = sanitizeStorageKey(key);
    return `memory://media/${cleanKey}`;
  }
}

export interface S3StorageConfig {
  endpoint: string;
  bucket: string;
  region?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  publicBaseUrl?: string;
  fetchFn?: typeof fetch;
}

/**
 * S3-compatible HTTP storage adapter (AWS S3, Cloudflare R2, MinIO).
 */
export class S3StorageProvider implements StorageProvider {
  readonly name = "s3-compatible";
  private readonly config: S3StorageConfig;
  private readonly fetchFn: typeof fetch;

  constructor(config: S3StorageConfig) {
    this.config = config;
    this.fetchFn = config.fetchFn ?? fetch;
  }

  private objectEndpoint(key: string): string {
    const cleanKey = sanitizeStorageKey(key);
    return `${this.config.endpoint.replace(/\/$/, "")}/${this.config.bucket}/${cleanKey}`;
  }

  private authHeaders(): Record<string, string> {
    if (this.config.accessKeyId && this.config.secretAccessKey) {
      return {
        "x-amz-access-key": this.config.accessKeyId,
      };
    }
    return {};
  }

  async put(
    key: string,
    data: Uint8Array | Buffer | string,
    contentType?: string
  ): Promise<StoragePutResult> {
    const cleanKey = sanitizeStorageKey(key);
    const bytes = toUint8Array(data);
    const mime = contentType ?? inferMimeFromKey(cleanKey);
    const res = await this.fetchFn(this.objectEndpoint(cleanKey), {
      method: "PUT",
      headers: {
        "Content-Type": mime,
        ...this.authHeaders(),
      },
      body: Buffer.from(bytes),
    });
    if (!res.ok) {
      throw new Error(`S3StorageProvider PUT failed with status ${res.status}`);
    }
    return {
      key: cleanKey,
      checksum: sha256Checksum(bytes),
      size: bytes.byteLength,
      contentType: mime,
      url: this.getUrl(cleanKey),
    };
  }

  async get(key: string): Promise<StoredObject | null> {
    const cleanKey = sanitizeStorageKey(key);
    const res = await this.fetchFn(this.objectEndpoint(cleanKey), {
      method: "GET",
      headers: this.authHeaders(),
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`S3StorageProvider GET failed with status ${res.status}`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    const mime = res.headers.get("content-type") ?? inferMimeFromKey(cleanKey);
    return {
      key: cleanKey,
      data: bytes,
      contentType: mime,
      checksum: sha256Checksum(bytes),
      size: bytes.byteLength,
    };
  }

  async exists(key: string): Promise<boolean> {
    const cleanKey = sanitizeStorageKey(key);
    const res = await this.fetchFn(this.objectEndpoint(cleanKey), {
      method: "HEAD",
      headers: this.authHeaders(),
    });
    return res.ok;
  }

  async delete(key: string): Promise<boolean> {
    const cleanKey = sanitizeStorageKey(key);
    const res = await this.fetchFn(this.objectEndpoint(cleanKey), {
      method: "DELETE",
      headers: this.authHeaders(),
    });
    return res.ok;
  }

  getUrl(key: string): string {
    const cleanKey = sanitizeStorageKey(key);
    if (this.config.publicBaseUrl) {
      return `${this.config.publicBaseUrl.replace(/\/$/, "")}/${cleanKey}`;
    }
    return this.objectEndpoint(cleanKey);
  }
}

export function createStorageProvider(
  env: Record<string, string | undefined> = process.env
): StorageProvider {
  if (env.S3_ENDPOINT && env.S3_BUCKET) {
    return new S3StorageProvider({
      endpoint: env.S3_ENDPOINT,
      bucket: env.S3_BUCKET,
      region: env.S3_REGION,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      publicBaseUrl: env.S3_PUBLIC_URL,
    });
  }
  return new LocalFileStorageProvider({
    baseDir: env.MEDIA_STORAGE_DIR ?? ".data/media",
  });
}
