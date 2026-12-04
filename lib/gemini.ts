import { GoogleGenAI, Type } from "@google/genai";

// Tried in order, first success wins. Unknown or overloaded models are skipped.
export const GEMINI_MODELS = [
  "gemini-3-flash-preview",
  "gemini-3.1-pro-preview",
  "gemini-3.5-flash",
  "gemini-3.6-flash",
  "gemini-3.7-flash",
  "gemini-4-hydrogen",
];

export const GEMINI_FAST_MODELS = [
  "gemini-3-flash-preview",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
];

export function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in .env");
  }
  return new GoogleGenAI({ apiKey });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function generateWithFallback(opts: {
  prompt: string;
  responseSchema?: Record<string, unknown>;
  timeoutMs?: number;
  models?: string[];
}): Promise<string> {
  const ai = getGeminiClient();
  const deadline = Date.now() + (opts.timeoutMs ?? 50_000);
  const models = opts.models ?? GEMINI_MODELS;
  let lastErr: unknown;

  for (const model of models) {
    if (Date.now() > deadline) break;
    try {
      const res = await ai.models.generateContent({
        model,
        contents: opts.prompt,
        ...(opts.responseSchema
          ? {
              config: {
                responseMimeType: "application/json",
                responseSchema: opts.responseSchema,
              },
            }
          : {}),
      });
      if (!res.text) throw new Error("Empty model response");
      return res.text;
    } catch (e: unknown) {
      lastErr = e;
      const status = (e as { status?: number })?.status;
      if (status === 401 || status === 403) throw e;
      await sleep(250);
    }
  }
  throw lastErr ?? new Error("All Gemini models failed");
}

export { Type };

export type MeetingLens =
  | "general"
  | "sales"
  | "standup"
  | "one_on_one"
  | "interview";

export const LENS_CONFIG: Record<
  MeetingLens,
  { label: string; description: string; instruction: string }
> = {
  general: {
    label: "General",
    description: "Balanced executive summary, decisions & action items",
    instruction:
      "Produce a clear, concise executive summary, key decisions, and concrete action items with owners and due dates when mentioned.",
  },
  sales: {
    label: "Sales Discovery",
    description: "Pain points, budget/timeline, objections & next steps",
    instruction:
      "Focus on buyer pain points, qualification signals (budget, authority, timeline), objections raised, and concrete next steps for closing.",
  },
  standup: {
    label: "Engineering Standup",
    description: "Progress, blockers, dependencies & immediate tasks",
    instruction:
      "Highlight completed work, current priorities, technical blockers or dependencies, and immediate follow-up tasks.",
  },
  one_on_one: {
    label: "1-on-1",
    description: "Feedback, growth goals, morale & commitments",
    instruction:
      "Capture key feedback exchanged, career/growth topics, concerns or blockers raised, and mutual commitments.",
  },
  interview: {
    label: "Interview",
    description: "Candidate strengths, signals, concerns & hiring fit",
    instruction:
      "Summarize candidate strengths, technical/role signals, potential concerns or gaps, and recommended next steps.",
  },
};

export const formatTimestamp = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
