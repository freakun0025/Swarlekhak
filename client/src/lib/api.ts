export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(status: number, message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (json !== undefined) headers.set("content-type", "application/json");
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      credentials: "same-origin",
      ...rest,
      headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your internet connection.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || `Request failed (${res.status}).`, data);
  return data as T;
}

export type User = {
  id: number;
  username: string;
  display_name: string;
  role: "student" | "examiner";
  preferred_language: string;
};

export type Question = { id: number; position: number; text: string; marks: number };
export type Answer = {
  question_id: number;
  text: string;
  status: "draft" | "confirmed";
  confirmed_text: string | null;
  confirmed_at: string | null;
  updated_at: string;
  revision_count: number;
};
export type Attempt = {
  id: number;
  exam_id: number;
  answer_language: string;
  started_at: string;
  deadline_at: string;
  submitted_at: string | null;
  submit_reason: string | null;
};
export type Exam = { id: number; title: string; instructions: string; language: string; duration_minutes: number };
export type AttemptDetail = { attempt: Attempt; exam: Exam; questions: Question[]; answers: Answer[]; serverTime: string };
