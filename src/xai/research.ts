import type { EvidenceBrief } from "../brief.ts";
import { condenseEvidence } from "../brief.ts";
import type { Progress } from "../progress.ts";
import type { ExternalRef, ResearchScratch } from "../schema.ts";
import { ResearchScratchSchema } from "../schema.ts";
import type { EvidencePack } from "../types.ts";
import {
  cacheKeyFor,
  createResponse,
  extractCitations,
  extractFunctionCalls,
  extractOutputText,
  parseJsonFromText,
  XAI_MODEL,
  type XaiFetch,
} from "./client.ts";
import { executeLocalTool, localFunctionTools } from "./tools.ts";

/** Initial call + a few tool rounds. Last turn omits tools so grok must write JSON. */
export const MAX_TURNS = 4;
const MAX_CALLS_PER_TURN = 4;

function xHandlesFromEvidence(pack: EvidencePack): string[] {
  const handles: string[] = [];
  for (const id of pack.local.identities) {
    for (const login of id.logins) handles.push(login);
  }
  for (const u of pack.github?.mentionableUsers ?? []) handles.push(u.login);
  return [...new Set(handles)].slice(0, 8);
}

function lifetime(pack: EvidencePack): { from?: string; to?: string } {
  const created = pack.github?.createdAt ?? pack.local.commits.commits.at(-1)?.authoredAt;
  const pushed = pack.github?.pushedAt ?? pack.local.commits.lastCommitAt;
  const from = created ? created.slice(0, 10) : undefined;
  const to = pushed ? pushed.slice(0, 10) : undefined;
  return { from, to };
}

export function researchTools(pack: EvidencePack) {
  const handles = xHandlesFromEvidence(pack);
  const { from, to } = lifetime(pack);
  const xSearch: Record<string, unknown> = { type: "x_search" };
  if (from) xSearch.from_date = from;
  if (to) xSearch.to_date = to;
  if (handles.length) xSearch.allowed_x_handles = handles;
  return [{ type: "web_search" }, xSearch, ...localFunctionTools()];
}

export function researchPrompt(brief: EvidenceBrief): string {
  const src = brief.source;
  return `Reconstruct original intent for ${src.url ?? src.clonePath}. Completeness % and A→B in the brief are locked.

Condensed evidence (titles/snippets only):
${JSON.stringify(brief)}

Use at most one web_search and one x_search. Call local tools only if Y/Z is unclear from the brief. Skip image generation. Cite evidence IDs. Do not invent burnout or dates. Z must already appear in TODOs, issues, or unmerged branches. Search only for notable forks, CVEs, or post-stall community discussion.

Return JSON: {"narrative":"short notes with citations","externalRefs":[{"url":"","title":"","kind":"blog|hn|x|docs|other","quote":""}],"externalEvolutionEvents":[{"id":"research:fork:2025","at":"ISO","year":2025,"kind":"fork|security|community","label":"","summary":"","evidenceIds":["https://…"],"source":"research"}]}`;
}

export async function runResearchPass(
  apiKey: string,
  pack: EvidencePack,
  repoPath: string,
  fetchImpl: XaiFetch = fetch,
  brief: EvidenceBrief = condenseEvidence(pack),
  progress?: Progress,
): Promise<ResearchScratch> {
  const tools = researchTools(pack);
  let input: unknown = [{ role: "user", content: researchPrompt(brief) }];
  let previousId: string | undefined;
  let last: Awaited<ReturnType<typeof createResponse>> | null = null;
  const extraUrls: string[] = [];
  const promptCacheKey = cacheKeyFor(pack.source.owner, pack.source.repo, pack.source.clonePath);
  progress?.info(`xAI research (up to ${MAX_TURNS} turns, ${XAI_MODEL}, streamed)`);

  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const lastTurn = turn === MAX_TURNS - 1;
    const body: Record<string, unknown> = {
      input,
      prompt_cache_key: promptCacheKey,
    };
    if (!lastTurn) body.tools = tools;
    if (previousId) body.previous_response_id = previousId;
    progress?.info(`research turn ${turn + 1}/${MAX_TURNS}${lastTurn ? " (final, no tools)" : ""}`);
    last = await createResponse(apiKey, body, fetchImpl, { progress });
    previousId = last.id;
    extraUrls.push(...extractCitations(last));
    const calls = extractFunctionCalls(last).slice(0, MAX_CALLS_PER_TURN);
    if (lastTurn || calls.length === 0) {
      progress?.info(`research turn ${turn + 1} finished`);
      break;
    }
    progress?.info(`research turn ${turn + 1} tools: ${calls.map((c) => c.name).join(", ")}`);
    input = [];
    for (const call of calls) {
      progress?.info(`tool ✓ ${call.name} (local)`);
      const output = await executeLocalTool(pack, repoPath, call.name, call.arguments);
      (input as unknown[]).push({
        type: "function_call_output",
        call_id: call.call_id,
        output,
      });
    }
  }

  const text = last ? extractOutputText(last) : "";
  let scratch: ResearchScratch;
  try {
    scratch = ResearchScratchSchema.parse(parseJsonFromText(text));
  } catch {
    scratch = {
      narrative: text || "Research pass returned no text.",
      externalRefs: [],
      externalEvolutionEvents: [],
    };
  }
  const seen = new Set(scratch.externalRefs.map((r) => r.url));
  for (const url of extraUrls) {
    if (seen.has(url)) continue;
    seen.add(url);
    scratch.externalRefs.push({ url, title: url, kind: "other" } satisfies ExternalRef);
  }
  return scratch;
}
