import type { EvidenceBrief } from "../brief.ts";
import { clip, condenseEvidence } from "../brief.ts";
import type { Progress } from "../progress.ts";
import {
  COLLECTORS_REVIVAL_PLACEHOLDER,
  mergeResearchEvents,
  summarizeTimeline,
} from "../evolution/build.ts";
import {
  RECONSTRUCTION_CARD_JSON_SCHEMA,
  ReconstructionCardSchema,
  type ReconstructionCard,
  type ResearchScratch,
} from "../schema.ts";
import type { EvolutionStory, EvidencePack, RevivalItem } from "../types.ts";
import { cacheKeyFor, createResponse, extractOutputText, jsonSchemaTextFormat, parseJsonFromText, type XaiFetch } from "./client.ts";

function candidateNames(pack: EvidencePack): string[] {
  return pack.score.missingFeatureCandidates.map((c) => c.name.toLowerCase());
}

function zAllowed(pack: EvidencePack, z: string): boolean {
  const needle = z.toLowerCase();
  const names = candidateNames(pack);
  if (names.some((n) => needle.includes(n) || n.includes(needle))) return true;
  const blobs = [
    ...pack.local.todos.map((t) => `${t.path} ${t.text}`),
    ...pack.local.branches.filter((b) => !b.isMerged).map((b) => b.shortName),
    ...(pack.github?.issues ?? []).map((i) => `${i.title} ${i.body ?? ""}`),
  ]
    .join("\n")
    .toLowerCase();
  return needle.split(/\W+/).filter((w) => w.length > 3).some((w) => blobs.includes(w));
}

const knownEvidence = (pack: EvidencePack): Set<string> => {
  const ids = new Set<string>();
  for (const e of pack.evolution.timeline) for (const id of e.evidenceIds) ids.add(id);
  for (const r of pack.evolution.roadmap) for (const id of r.evidenceIds) ids.add(id);
  return ids;
};

function filterRevival(
  items: RevivalItem[],
  pack: EvidencePack,
  research?: ResearchScratch,
): RevivalItem[] {
  const known = knownEvidence(pack);
  for (const e of research?.externalEvolutionEvents ?? []) {
    known.add(e.id);
    for (const id of e.evidenceIds) known.add(id);
  }
  return items.filter(
    (i) =>
      i.item.trim() &&
      i.reason.trim() &&
      i.evidenceIds.length > 0 &&
      i.evidenceIds.some((id) => known.has(id) || id.startsWith("http")),
  );
}

export function lockComputedFields(
  card: ReconstructionCard,
  pack: EvidencePack,
): ReconstructionCard {
  const topZ = pack.score.missingFeatureCandidates[0]?.name;
  const missing = zAllowed(pack, card.mostLikelyMissingFeature)
    ? card.mostLikelyMissingFeature
    : topZ ?? card.mostLikelyMissingFeature;
  return {
    ...card,
    completenessPercent: pack.score.percent,
    completenessFormula: pack.score.formula,
    completenessCounts: pack.score.counts,
    architectureFrom: pack.score.architectureFrom,
    architectureTo: pack.score.architectureTo,
    transitionNote: pack.score.transitionNote,
    mostLikelyMissingFeature: missing,
    evolutionSummary: card.evolutionSummary?.trim() || summarizeTimeline(pack.evolution.timeline),
    revivalSummary: card.revivalSummary?.trim() || pack.evolution.revival.summary,
  };
}

export function lockEvolutionFields(
  card: ReconstructionCard,
  pack: EvidencePack,
  research?: ResearchScratch,
): EvolutionStory {
  const timeline = mergeResearchEvents(
    pack.evolution.timeline,
    research?.externalEvolutionEvents ?? [],
  );
  const preserve = filterRevival(card.revivalPreserve ?? [], pack, research);
  const discard = filterRevival(card.revivalDiscard ?? [], pack, research);
  const summary =
    card.revivalSummary?.trim() && card.revivalSummary !== COLLECTORS_REVIVAL_PLACEHOLDER
      ? card.revivalSummary.trim()
      : pack.evolution.revival.summary;
  return {
    timeline,
    roadmap: pack.evolution.roadmap,
    revival: {
      preserve,
      discard,
      summary,
    },
  };
}

export function cardPrompt(brief: EvidenceBrief, research: ResearchScratch): string {
  const score = brief.computed;
  const rest = {
    source: brief.source,
    local: brief.local,
    github: brief.github,
    githubWarning: brief.githubWarning,
    urls: brief.urls,
  };
  return `Fill the reconstruction card. Copy completeness % and A→B exactly.

Locked: completenessPercent=${score.completenessPercent} formula=${score.formula} counts=${JSON.stringify(score.counts)} ${score.architectureFrom}→${score.architectureTo} ${score.transitionNote ?? ""}
Stop hypotheses: ${JSON.stringify(score.stopHypotheses)}
Z candidates (pick Z from these): ${JSON.stringify(score.missingFeatureCandidates)}
Timeline/roadmap (dates locked): ${JSON.stringify(brief.evolution)}
Brief: ${JSON.stringify(rest)}
Research: ${clip(research.narrative, 4000)}
Refs: ${JSON.stringify(research.externalRefs.slice(0, 12))}
External events: ${JSON.stringify((research.externalEvolutionEvents ?? []).slice(0, 8))}

X = what the author was building, not a pitch. evolutionSummary: 2–3 sentences, collector dates only. Revival preserve/discard must cite evidenceIds. Do not invent features.`;
}

export async function runCardPass(
  apiKey: string,
  pack: EvidencePack,
  research: ResearchScratch,
  fetchImpl: XaiFetch = fetch,
  brief: EvidenceBrief = condenseEvidence(pack),
  progress?: Progress,
): Promise<ReconstructionCard> {
  const response = await createResponse(
    apiKey,
    {
      input: [{ role: "user", content: cardPrompt(brief, research) }],
      prompt_cache_key: cacheKeyFor(pack.source.owner, pack.source.repo, pack.source.clonePath),
      ...jsonSchemaTextFormat("reconstruction_card", RECONSTRUCTION_CARD_JSON_SCHEMA),
    },
    fetchImpl,
    { progress },
  );
  const text = extractOutputText(response);
  const parsed = ReconstructionCardSchema.parse(parseJsonFromText(text));
  const locked = lockComputedFields(parsed, pack);
  pack.evolution = lockEvolutionFields(locked, pack, research);
  return locked;
}
