import { describeToolItem, isLiveToolItem, parseSseData, readSseResponse, type SseEvent } from "./stream.ts";
import type { Progress } from "../progress.ts";

export const XAI_RESPONSES_URL = "https://api.x.ai/v1/responses";
export const XAI_MODEL = "grok-code-fast-1";

export type XaiFetch = typeof fetch;

export type FunctionCallItem = {
  type: "function_call";
  call_id: string;
  name: string;
  arguments: string;
};

export type XaiResponse = {
  id: string;
  status?: string;
  output?: unknown[];
  output_text?: string;
  error?: { message?: string } | null;
};

export function jsonSchemaTextFormat(name: string, schema: object): Record<string, unknown> {
  return {
    text: {
      format: {
        type: "json_schema",
        name,
        strict: true,
        schema,
      },
    },
  };
}

export function logLiveToolEvent(progress: Progress | undefined, event: SseEvent): void {
  if (!progress || !isLiveToolItem(event.item)) return;
  const server = event.item.type !== "function_call";
  if (event.type === "response.output_item.added") {
    progress.info(`tool → ${describeToolItem(event.item)}`);
  } else if (event.type === "response.output_item.done" && server) {
    progress.info(`tool ✓ ${describeToolItem(event.item)}`);
  }
}

export async function createResponse(
  apiKey: string,
  body: Record<string, unknown>,
  fetchImpl: XaiFetch = fetch,
  options: { stream?: boolean; progress?: Progress } = {},
): Promise<XaiResponse> {
  const stream = options.stream !== false;
  const res = await fetchImpl(XAI_RESPONSES_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: XAI_MODEL, stream, ...body }),
  });
  const contentType = res.headers.get("content-type") ?? "";
  const sse = stream && contentType.includes("event-stream");

  if (!res.ok) {
    const text = await res.text();
    let message = text.slice(0, 500);
    try {
      const json = JSON.parse(text) as XaiResponse;
      message = json.error?.message ?? message;
    } catch {
      /* keep slice */
    }
    throw new Error(`xAI Responses HTTP ${res.status}: ${message}`);
  }

  if (sse) {
    const completed = await readSseResponse(res, (event) => logLiveToolEvent(options.progress, event));
    return completed as XaiResponse;
  }

  const text = await res.text();
  if (text.startsWith("data:")) {
    const events = text.split(/\n\n/).map(parseSseData).filter(Boolean) as SseEvent[];
    for (const event of events) logLiveToolEvent(options.progress, event);
    const done = events.find((e) => e.type === "response.completed" || e.type === "response.done");
    if (done?.response?.id) return done.response as XaiResponse;
  }

  let json: XaiResponse;
  try {
    json = JSON.parse(text) as XaiResponse;
  } catch {
    throw new Error(`xAI Responses HTTP ${res.status}: ${text.slice(0, 500)}`);
  }
  return json;
}

export function extractOutputText(response: XaiResponse): string {
  if (typeof response.output_text === "string" && response.output_text.trim()) {
    return response.output_text;
  }
  const chunks: string[] = [];
  for (const item of response.output ?? []) {
    if (!item || typeof item !== "object") continue;
    const rec = item as { type?: string; content?: unknown };
    if (rec.type !== "message" || !Array.isArray(rec.content)) continue;
    for (const part of rec.content) {
      if (!part || typeof part !== "object") continue;
      const p = part as { type?: string; text?: string };
      if (typeof p.text === "string") chunks.push(p.text);
    }
  }
  return chunks.join("\n");
}

export function extractFunctionCalls(response: XaiResponse): FunctionCallItem[] {
  const calls: FunctionCallItem[] = [];
  for (const item of response.output ?? []) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    if (rec.type === "function_call" && typeof rec.name === "string" && typeof rec.call_id === "string") {
      calls.push({
        type: "function_call",
        call_id: rec.call_id,
        name: rec.name,
        arguments: typeof rec.arguments === "string" ? rec.arguments : JSON.stringify(rec.arguments ?? {}),
      });
    }
  }
  return calls;
}

export function extractCitations(response: XaiResponse): string[] {
  const urls: string[] = [];
  const rec = response as unknown as { citations?: unknown };
  if (Array.isArray(rec.citations)) {
    for (const c of rec.citations) {
      if (typeof c === "string") urls.push(c);
      else if (c && typeof c === "object" && "url" in c && typeof (c as { url: unknown }).url === "string") {
        urls.push((c as { url: string }).url);
      }
    }
  }
  return urls;
}

export function parseJsonFromText(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("No JSON object in model output");
  return JSON.parse(raw.slice(start, end + 1));
}

export function cacheKeyFor(owner: string | null, repo: string | null, clonePath: string): string {
  if (owner && repo) return `everyprojectmove:${owner}/${repo}`;
  return `everyprojectmove:${clonePath}`;
}
