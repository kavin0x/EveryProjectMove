import type { ReconstructionCard } from "./schema.ts";
import type { EvidencePack } from "./types.ts";
import { renderEvolutionTree, repoNameFromPack } from "./render-evolution.ts";

export function renderCard(card: ReconstructionCard): string {
  const transition =
    card.architectureFrom === card.architectureTo
      ? `${card.architectureFrom} → ${card.architectureTo}`
      : `${card.architectureFrom} → ${card.architectureTo}`;
  return [
    "Project originally intended to:",
    `    ${indentBody(card.originallyIntended)}`,
    "",
    "Development stopped because:",
    `    ${indentBody(card.stoppedBecause)}`,
    "",
    "Most likely missing feature:",
    `    ${indentBody(card.mostLikelyMissingFeature)}`,
    "",
    "Architecture was transitioning from:",
    `    ${transition}`,
    "",
    "The unfinished implementation is:",
    `    ${card.completenessPercent}% complete`,
  ].join("\n");
}

function indentBody(text: string): string {
  return text.trim().replace(/\n+/g, "\n    ");
}

export function renderAppendix(card: ReconstructionCard, pack: EvidencePack): string {
  const lines = [
    "",
    "## Evidence appendix",
    "",
    `Confidence: ${(card.confidence * 100).toFixed(0)}%`,
    "",
    "### Completeness (computed, not generated)",
    "",
    "```",
    card.completenessFormula,
    `claimed=${card.completenessCounts.claimed} present=${card.completenessCounts.present} stubs_unmatched=${card.completenessCounts.stubsUnmatched} unmerged=${card.completenessCounts.unmerged}`,
    "```",
    "",
  ];
  if (card.transitionNote) {
    lines.push(`Transition note: ${card.transitionNote}`, "");
  }
  lines.push("### Citations", "");
  if (card.citations.length === 0) lines.push("(none)");
  for (const c of card.citations) {
    lines.push(`- \`${c.id}\` (${c.kind}) ${c.summary}`);
  }
  lines.push("", "### Collector stats", "");
  lines.push(`- Commits: ${pack.local.commits.commits.length}`);
  lines.push(`- Last commit: ${pack.local.commits.lastCommitAt ?? "unknown"}`);
  lines.push(`- Stall: ${pack.local.commits.stallDays ?? "n/a"} days`);
  lines.push(`- TODOs: ${pack.local.todos.length}`);
  lines.push(`- Abandoned hits: ${pack.local.abandoned.length}`);
  lines.push(`- Identities: ${pack.local.identities.length}`);
  if (pack.github) {
    lines.push(
      `- GitHub: ${pack.github.issues.length} issues, ${pack.github.pullRequests.length} PRs, ${pack.github.discussions.length} discussions, archived=${pack.github.isArchived}`,
    );
    if (pack.github.truncated.issues || pack.github.truncated.pullRequests || pack.github.truncated.discussions) {
      lines.push(`- Truncated: ${JSON.stringify(pack.github.truncated)}`);
    }
  } else {
    lines.push(`- GitHub: skipped (${pack.githubWarning ?? "no snapshot"})`);
  }
  lines.push("", "### Claimed features", "");
  for (const f of pack.score.claimed) {
    lines.push(`- ${f.name} ← ${f.source} (${f.evidenceId})`);
  }
  lines.push("", "### Present", "");
  for (const p of pack.score.present) {
    lines.push(`- ${p.name} @ ${p.path}${p.hasTests ? " (tested)" : ""}`);
  }
  lines.push("", "### Missing-feature candidates", "");
  for (const c of pack.score.missingFeatureCandidates) {
    lines.push(`- ${c.name} (score ${c.score}, ${c.sources.join(", ")})`);
  }
  if (card.evolutionSummary) {
    lines.push("", "### Evolutionary arc", "", card.evolutionSummary);
  }
  if (card.revivalSummary) {
    lines.push("", "### Revival", "", card.revivalSummary);
  }
  lines.push("", "Full year-by-year timeline, inferred roadmap, and revival Q&A: see `evolution.md`.");
  return lines.join("\n");
}

export function renderMarkdown(card: ReconstructionCard, pack: EvidencePack): string {
  const name = repoNameFromPack(pack.source.owner, pack.source.repo);
  const tree = pack.evolution.timeline.length
    ? `\n${renderEvolutionTree(pack.evolution, name)}\n`
    : "";
  return `${renderCard(card)}\n${tree}${renderAppendix(card, pack)}\n`;
}
