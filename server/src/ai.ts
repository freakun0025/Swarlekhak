// AI providers for Study Mode only. Exam Mode never imports this file.
//  - Google Gemini (GEMINI_API_KEY): has a free tier from Google AI Studio.
//  - Anthropic Claude (ANTHROPIC_API_KEY): paid.
// Choose with STUDY_AI_PROVIDER=gemini|claude; otherwise whichever key is set (Gemini first).
import Anthropic from "@anthropic-ai/sdk";
import { ApiError as GeminiApiError, GoogleGenAI, type Content, type Part } from "@google/genai";

export type ChatMsg = { role: "user" | "assistant"; content: string };
export type Attachment = { name: string; mime: string; data: Buffer };
export type AiResult = { reply: string; refused?: boolean; truncated?: boolean };

/** Errors with a student-friendly message and an HTTP status for the API response. */
export class AiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

interface Provider {
  name: "gemini" | "claude";
  model(): Promise<string>;
  generate(system: string, messages: ChatMsg[], attachment?: Attachment): Promise<AiResult>;
}

// ---------------- Gemini ----------------
function geminiProvider(apiKey: string): Provider {
  // GEMINI_BASE_URL is only for tests against a local mock.
  const ai = new GoogleGenAI({ apiKey, ...(process.env.GEMINI_BASE_URL ? { httpOptions: { baseUrl: process.env.GEMINI_BASE_URL } } : {}) });
  const FALLBACK_MODEL = "gemini-3.8-flash"; // model used in the SDK's own README (v3.6)
  let chosen: Promise<string> | null = null;

  // Pick the newest stable "flash" text model this key can use, unless GEMINI_MODEL is set.
  const discover = async (): Promise<string> => {
    if (process.env.GEMINI_MODEL) return process.env.GEMINI_MODEL;
    try {
      const pager = await ai.models.list({ config: { pageSize: 100 } });
      const names: string[] = [];
      for await (const m of pager) {
        const name = (m.name ?? "").replace(/^models\//, "");
        const actions = m.supportedActions ?? [];
        if (!/^gemini-\d+(\.\d+)?-flash$/.test(name)) continue; // stable, plain "flash" only
        if (actions.length && !actions.includes("generateContent")) continue;
        names.push(name);
      }
      const version = (n: string) => Number(n.match(/^gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
      names.sort((a, b) => version(b) - version(a));
      if (names[0]) {
        console.log(`Study Mode: using Gemini model ${names[0]}`);
        return names[0];
      }
    } catch (e) {
      console.warn("Could not list Gemini models; using fallback.", (e as Error).message);
    }
    return FALLBACK_MODEL;
  };

  return {
    name: "gemini",
    model: () => (chosen ??= discover()),
    async generate(system, messages, attachment) {
      const contents: Content[] = messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));
      if (attachment) {
        const filePart: Part = { inlineData: { mimeType: attachment.mime, data: attachment.data.toString("base64") } };
        contents[0].parts = [filePart, { text: `(Attached file: ${attachment.name})\n\n${messages[0].content}` }];
      }
      try {
        const response = await ai.models.generateContent({
          model: await this.model(),
          contents,
          config: { systemInstruction: system, maxOutputTokens: 4096 },
        });
        const text = response.text?.trim();
        const finish = response.candidates?.[0]?.finishReason;
        if (!text) {
          if (response.promptFeedback?.blockReason || finish === "SAFETY" || finish === "PROHIBITED_CONTENT") {
            return { reply: "Sorry, I can't help with that request. Try asking about the topic in a different way.", refused: true };
          }
          return { reply: "I didn't get a reply. Please ask again." };
        }
        return { reply: text, truncated: finish === "MAX_TOKENS" };
      } catch (error) {
        console.error("Gemini error:", error);
        if (error instanceof GeminiApiError) {
          if (error.status === 429)
            throw new AiError(429, "The free AI quota is used up for now. Please wait a minute and try again.");
          if (error.status === 400) throw new AiError(400, "The AI could not read this request (the file may be too large or unreadable).");
          if (error.status === 401 || error.status === 403) throw new AiError(502, "The AI service rejected the server's API key.");
          if (error.status === 404) {
            chosen = null; // model may have been retired; rediscover next time
            throw new AiError(502, "The AI model is unavailable. Please try again.");
          }
        }
        throw new AiError(502, "The AI service had a problem. Please try again.");
      }
    },
  };
}

// ---------------- Claude ----------------
function claudeProvider(): Provider {
  const client = new Anthropic();
  const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
  const EFFORT = (process.env.ANTHROPIC_EFFORT || "low") as "low" | "medium" | "high";
  return {
    name: "claude",
    model: async () => MODEL,
    async generate(system, messages, attachment) {
      const apiMessages: Anthropic.Beta.BetaMessageParam[] = messages.map((m) => ({ role: m.role, content: m.content }));
      if (attachment) {
        const data = attachment.data.toString("base64");
        const block: Anthropic.Beta.BetaContentBlockParam =
          attachment.mime === "application/pdf"
            ? { type: "document", source: { type: "base64", media_type: "application/pdf", data }, title: attachment.name, cache_control: { type: "ephemeral" } }
            : {
                type: "image",
                source: { type: "base64", media_type: attachment.mime as "image/png" | "image/jpeg" | "image/gif" | "image/webp", data },
                cache_control: { type: "ephemeral" },
              };
        apiMessages[0].content = [block, { type: "text", text: `(Attached file: ${attachment.name})\n\n${messages[0].content}` }];
      }
      try {
        const response = await client.beta.messages.create({
          model: MODEL,
          max_tokens: 8000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort: EFFORT },
          system,
          messages: apiMessages,
        });
        if (response.stop_reason === "refusal") {
          return { reply: "Sorry, I can't help with that request. Try asking about the topic in a different way.", refused: true };
        }
        const reply = response.content
          .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
          .map((b) => b.text)
          .join("\n")
          .trim();
        return { reply: reply || "I didn't get a reply. Please ask again.", truncated: response.stop_reason === "max_tokens" };
      } catch (error) {
        console.error("Claude error:", error);
        if (error instanceof Anthropic.AuthenticationError) throw new AiError(502, "The AI service rejected the server's API key.");
        if (error instanceof Anthropic.RateLimitError) throw new AiError(429, "The AI service is busy. Please wait a moment and try again.");
        if (error instanceof Anthropic.BadRequestError)
          throw new AiError(400, "The AI could not process this request (the file may be too large or unreadable).");
        throw new AiError(502, "The AI service had a problem. Please try again.");
      }
    },
  };
}

function pickProvider(): Provider | null {
  const want = process.env.STUDY_AI_PROVIDER?.toLowerCase();
  const gemini = process.env.GEMINI_API_KEY;
  const claude = process.env.ANTHROPIC_API_KEY;
  if (want === "claude" && claude) return claudeProvider();
  if (want === "gemini" && gemini) return geminiProvider(gemini);
  if (gemini) return geminiProvider(gemini);
  if (claude) return claudeProvider();
  return null;
}

export const provider = pickProvider();
