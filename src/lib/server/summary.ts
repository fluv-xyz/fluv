import "server-only";
import { checkModelText, factsBlock, SYSTEM_PROMPT } from "@/lib/report/summaryGuard";
import type { Line, Summary } from "@/lib/report/types";

/*
 * Optional language-model wording of the summary. Facts, indicators and their status are computed by plain code before
 * this runs; the model only words them, inside the guard rails of src/lib/report/summaryGuard.ts (untrusted token text
 * fenced as data on the way in, the text checked against the facts on the way out). A refused text falls back to the
 * rule-based summary and the page says why.
 * Configuration (server only, all optional): LLM_API_KEY, LLM_API_URL (an OpenAI-compatible chat completions URL,
 * default OpenRouter), LLM_MODEL (default below). Without LLM_API_KEY the rule-based summary is used and the page says so.
 */

const DEFAULT_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "openai/gpt-4o-mini";

export const llmConfigured = () => Boolean(process.env.LLM_API_KEY?.trim());

export async function modelSummary(lines: Line[], fallback: Summary): Promise<Summary> {
  const key = process.env.LLM_API_KEY?.trim();
  if (!key) return { ...fallback, fallbackReason: "No model configured on this site: rule-based summary." };
  const model = process.env.LLM_MODEL?.trim() || DEFAULT_MODEL;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(process.env.LLM_API_URL?.trim() || DEFAULT_URL, {
      method: "POST",
      signal: ctrl.signal,
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 260,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: factsBlock(lines) },
        ],
      }),
    });
    if (!res.ok) return { ...fallback, fallbackReason: `The model endpoint answered HTTP ${res.status}: rule-based summary shown.` };
    const body = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[] };
    const text = String(body.choices?.[0]?.message?.content ?? "");
    const refused = checkModelText(text, lines);
    if (refused) return { ...fallback, fallbackReason: `Model text refused (${refused}): rule-based summary shown.` };
    return { text: text.trim(), by: String(body.model || model).replace(/[^\w./:-]/g, "").slice(0, 80) };
  } catch {
    return { ...fallback, fallbackReason: "The model did not answer in time: rule-based summary shown." };
  } finally {
    clearTimeout(timer);
  }
}
