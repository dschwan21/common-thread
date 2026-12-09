export type IndexEntryJob = {
  kind: "index-entry" | "index.entry";
  entryId: string;
};

export type TranscribeMediaJob = {
  kind: "transcribe-media";
  entryId: string;
  storageKey: string;
  mime: string;
  filename?: string;
  duration_s?: number;
  speakerName?: string;
  hintText?: string;
};

export type GenerateAudioJob = {
  kind: "generate-audio" | "audio.generate";
  targetType?: "thread" | "entry";
  targetId?: string;
  threadId?: string;
  entryId?: string;
  voiceSet?: string;
  actorUserId?: string | null;
  invalidateEntryId?: string;
};

export type SendNotificationJob = {
  kind: "send-notification";
  userId: string;
  email?: string;
  subject: string;
  text: string;
  html?: string;
  notificationKind?: string;
  metadata?: Record<string, unknown>;
};

export type CaptureOcrJob = {
  kind: "capture.ocr";
  entryId: string;
  storageKey?: string;
  instruction?: string;
};

export type WorkerJob =
  | IndexEntryJob
  | TranscribeMediaJob
  | GenerateAudioJob
  | SendNotificationJob
  | CaptureOcrJob;

export type JobStatus = "queued" | "running" | "completed" | "failed";

export interface JobResult {
  ok: boolean;
  detail: string;
  data?: Record<string, unknown>;
}

export interface JobRecord<T extends WorkerJob = WorkerJob> {
  id: string;
  kind: T["kind"];
  payload: T;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  result?: JobResult;
  error?: string;
}

export interface EnqueueOptions {
  maxAttempts?: number;
}

export interface JobQueue {
  readonly mode: "in-process" | "redis";
  enqueue<T extends WorkerJob>(
    payload: T,
    options?: EnqueueOptions
  ): Promise<JobRecord<T>>;
  getJob(id: string): Promise<JobRecord | null>;
  listJobs(filter?: {
    status?: JobStatus;
    kind?: WorkerJob["kind"];
  }): Promise<JobRecord[]>;
  drain(): Promise<void>;
  close(): Promise<void>;
}
