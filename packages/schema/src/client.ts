import type {
  AuthSessionResponse,
  CompareResponse,
  CreateEntryRequest,
  CreateHubRequest,
  CreateLinkRequest,
  CreateNoteRequest,
  CreatePassageRequest,
  CreateResponseRequest,
  CreateSubjectRequest,
  CreateThreadRequest,
  CreateThreadSectionRequest,
  HubGraphResponse,
  ResponseWithFlag,
  SearchResponse,
  SpaceDetailResponse,
  ThreadDetailResponse,
  UpsertReplyFlagRequest,
} from "./api-contracts.js";
import type {
  Entry,
  EntryVersion,
  GeneratedAudio,
  Hub,
  Link,
  Note,
  Passage,
  ReplyFlag,
  Subject,
  Thread,
  ThreadSection,
} from "./entities.js";

export interface CommonThreadClientOptions {
  baseUrl: string;
  token?: string;
  fetchImpl?: typeof fetch;
}

export class CommonThreadClient {
  private readonly baseUrl: string;
  private token?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: CommonThreadClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.token = options.token;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  setToken(token: string | undefined): void {
    this.token = token;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    extraHeaders?: Record<string, string>
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...extraHeaders,
    };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: "include",
    });

    if (!res.ok) {
      const text = await res.text();
      let message = text;
      try {
        const parsed = JSON.parse(text) as { error?: { message?: string } };
        message = parsed.error?.message ?? text;
      } catch {
        // leave raw text
      }
      throw new Error(`HTTP ${res.status} ${method} ${path}: ${message}`);
    }

    if (res.status === 204) {
      return undefined as T;
    }
    return (await res.json()) as T;
  }

  getMe(): Promise<AuthSessionResponse> {
    return this.request("GET", "/v1/me");
  }

  devLogin(input: { email?: string; handle?: string }): Promise<AuthSessionResponse> {
    return this.request("POST", "/v1/auth/dev-login", input);
  }

  getSpace(handle: string): Promise<SpaceDetailResponse> {
    return this.request("GET", `/v1/spaces/${encodeURIComponent(handle)}`);
  }

  getHubGraph(hubId: string): Promise<HubGraphResponse> {
    return this.request("GET", `/v1/hubs/${encodeURIComponent(hubId)}/graph`);
  }

  createHub(spaceId: string, input: CreateHubRequest): Promise<Hub> {
    return this.request("POST", `/v1/spaces/${encodeURIComponent(spaceId)}/hubs`, input);
  }

  createSubject(hubId: string, input: CreateSubjectRequest): Promise<Subject> {
    return this.request("POST", `/v1/hubs/${encodeURIComponent(hubId)}/subjects`, input);
  }

  getThread(threadId: string): Promise<ThreadDetailResponse> {
    return this.request("GET", `/v1/threads/${encodeURIComponent(threadId)}`);
  }

  createThread(hubId: string, input: CreateThreadRequest): Promise<Thread> {
    return this.request("POST", `/v1/hubs/${encodeURIComponent(hubId)}/threads`, input);
  }

  createThreadSection(
    threadId: string,
    input: CreateThreadSectionRequest
  ): Promise<ThreadSection> {
    return this.request(
      "POST",
      `/v1/threads/${encodeURIComponent(threadId)}/sections`,
      input
    );
  }

  createEntry(
    threadId: string,
    input: CreateEntryRequest
  ): Promise<{ entry: Entry; version: EntryVersion }> {
    return this.request(
      "POST",
      `/v1/threads/${encodeURIComponent(threadId)}/entries`,
      input
    );
  }

  getEntryVersions(entryId: string): Promise<EntryVersion[]> {
    return this.request(
      "GET",
      `/v1/entries/${encodeURIComponent(entryId)}/versions`
    );
  }

  createPassage(
    entryId: string,
    input: CreatePassageRequest
  ): Promise<Passage> {
    return this.request(
      "POST",
      `/v1/entries/${encodeURIComponent(entryId)}/passages`,
      input
    );
  }

  createNote(input: CreateNoteRequest): Promise<Note> {
    return this.request("POST", "/v1/notes", input);
  }

  createLink(input: CreateLinkRequest): Promise<Link> {
    return this.request("POST", "/v1/links", input);
  }

  compare(refA: string, refB: string): Promise<CompareResponse> {
    const qs = new URLSearchParams({ a: refA, b: refB }).toString();
    return this.request("GET", `/v1/compare?${qs}`);
  }

  search(params: {
    q: string;
    scope?: string;
    mode?: string;
  }): Promise<SearchResponse> {
    const qs = new URLSearchParams();
    qs.set("q", params.q);
    if (params.scope) qs.set("scope", params.scope);
    if (params.mode) qs.set("mode", params.mode);
    return this.request("GET", `/v1/search?${qs.toString()}`);
  }

  listPassageResponses(passageId: string): Promise<ResponseWithFlag[]> {
    return this.request(
      "GET",
      `/v1/passages/${encodeURIComponent(passageId)}/responses`
    );
  }

  createResponse(
    passageId: string,
    input: CreateResponseRequest
  ): Promise<ResponseWithFlag> {
    return this.request(
      "POST",
      `/v1/passages/${encodeURIComponent(passageId)}/respond`,
      input
    );
  }

  upsertReplyFlag(
    responseId: string,
    input: UpsertReplyFlagRequest
  ): Promise<ReplyFlag> {
    return this.request(
      "PUT",
      `/v1/responses/${encodeURIComponent(responseId)}/reply-flag`,
      input
    );
  }

  requestAudio(input: {
    target_type: "hub" | "thread" | "entry";
    target_id: string;
    voice_set?: string;
  }): Promise<GeneratedAudio> {
    return this.request("POST", "/v1/audio", input);
  }
}
