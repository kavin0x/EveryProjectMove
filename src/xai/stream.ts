export type StreamedResponse = {
  id: string;
  status?: string;
  output?: unknown[];
  output_text?: string;
  error?: { message?: string } | null;
  citations?: unknown;
};

export type SseEvent = {
  type: string;
  item?: Record<string, unknown>;
  delta?: string;
  response?: StreamedResponse;
  error?: { message?: string } | null;
};

const SERVER_TOOLS = new Set([
  "web_search_call",
  "x_search_call",
  "code_interpreter_call",
  "code_execution_call",
  "file_search_call",
  "mcp_call",
]);

export function parseSseData(block: string): SseEvent | null {
  const lines = block.split(/\r?\n/);
  const data = lines
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trimStart())
    .join("\n")
    .trim();
  if (!data || data === "[DONE]") return null;
  const parsed = JSON.parse(data) as SseEvent;
  if (!parsed || typeof parsed !== "object" || typeof parsed.type !== "string") return null;
  return parsed;
}

export function describeToolItem(item: Record<string, unknown>): string {
  const type = String(item.type ?? "tool");
  const name =
    typeof item.name === "string"
      ? item.name
      : type.endsWith("_call")
        ? type.slice(0, -5)
        : type;
  let extra = "";
  if (typeof item.arguments === "string" && item.arguments.trim()) extra = item.arguments;
  else if (item.action != null) extra = JSON.stringify(item.action);
  else if (typeof item.query === "string") extra = item.query;
  extra = extra.replace(/\s+/g, " ").trim();
  if (extra.length > 140) extra = `${extra.slice(0, 140)}…`;
  return extra ? `${name} ${extra}` : name;
}

export function isLiveToolItem(item: Record<string, unknown> | undefined): item is Record<string, unknown> {
  if (!item || typeof item.type !== "string") return false;
  return item.type === "function_call" || SERVER_TOOLS.has(item.type);
}

export async function readSseResponse(res: Response, onEvent?: (event: SseEvent) => void): Promise<StreamedResponse> {
  if (!res.body) throw new Error("xAI stream: empty body");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let completed: StreamedResponse | null = null;

  const consume = (block: string) => {
    const event = parseSseData(block);
    if (!event) return;
    onEvent?.(event);
    if (event.type === "error") {
      throw new Error(event.error?.message ?? "xAI stream error");
    }
    if (event.type === "response.completed" || event.type === "response.done") {
      if (event.response?.id) completed = event.response;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    buf = buf.replace(/\r\n/g, "\n");
    let idx: number;
    while ((idx = buf.indexOf("\n\n")) !== -1) {
      const block = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      consume(block);
    }
  }
  if (buf.trim()) consume(buf);

  if (!completed) throw new Error("xAI stream ended without response.completed");
  return completed;
}
