import { resolve } from "node:path";
import { resolveGithubToken, requireXaiKey } from "./auth.ts";
import { condenseEvidence, type EvidenceBrief } from "./brief.ts";
import { cloneRepo, workdirClonePath } from "./clone.ts";
import { collectLocal } from "./collectors/index.ts";
import { collectIdentities } from "./collectors/identities.ts";
import { fetchGithubSnapshot } from "./github/graphql.ts";
import { parseGitHubUrl, type GitHubRepoRef } from "./github/url.ts";
import { renderCard, renderMarkdown } from "./render.ts";
import { renderEvolutionMarkdown, renderEvolutionTree, repoNameFromPack } from "./render-evolution.ts";
import {
  EvolutionStorySchema,
  ReconstructionCardSchema,
  type ExternalRef,
  type ReconstructionCard,
  type ResearchScratch,
} from "./schema.ts";
import { scoreEvidence } from "./score.ts";
import { buildEvolution, summarizeTimeline } from "./evolution/build.ts";
import type { EvidencePack, GitHubSnapshot } from "./types.ts";
import { createProgress, type Progress } from "./progress.ts";
import { runCardPass } from "./xai/card.ts";
import { XAI_MODEL, type XaiFetch } from "./xai/client.ts";
import { runResearchPass } from "./xai/research.ts";

export type ReconstructOptions = {
  githubUrl?: string;
  localPath?: string;
  outDir: string;
  workdir: string;
  collectorsOnly?: boolean;
  fetchImpl?: typeof fetch;
  now?: Date;
  progress?: Progress;
};

const URL_RE = /https?:\/\/[^\s)\]>'"]+/g;

function readmeProse(excerpt: string): string {
  return excerpt
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("-") && !l.startsWith("*") && !/^\d+\./.test(l))
    .slice(0, 2)
    .join(" ");
}

function originallyIntended(pack: EvidencePack): string {
  const latest = pack.local.readmeVersions[pack.local.readmeVersions.length - 1];
  const prose = latest ? readmeProse(latest.excerpt) : "";
  if (prose) return prose;
  const desc = pack.github?.description?.trim();
  if (desc) return desc;
  return latest?.title ?? "Unknown product (no README)";
}

export function collectExternalRefs(pack: EvidencePack): ExternalRef[] {
  const blobs: { text: string; kind: string }[] = [
    { text: pack.local.readmeVersions.at(-1)?.excerpt ?? "", kind: "docs" },
    { text: pack.github?.description ?? "", kind: "docs" },
  ];
  for (const release of pack.github?.releases ?? []) {
    blobs.push({ text: `${release.name ?? ""} ${release.description ?? ""}`, kind: "docs" });
  }
  const seen = new Set<string>();
  const refs: ExternalRef[] = [];
  for (const { text, kind } of blobs) {
    for (const match of text.matchAll(URL_RE)) {
      const url = match[0].replace(/[.,;]+$/, "");
      if (seen.has(url)) continue;
      seen.add(url);
      refs.push({ url, title: url, kind });
    }
  }
  return refs;
}

/** Deterministic card from collectors. Used by --collectors-only and as a no-LLM fallback. */
export function reconstructCard(pack: EvidencePack): ReconstructionCard {
  const latest = pack.local.readmeVersions[pack.local.readmeVersions.length - 1];
  const first = pack.local.readmeVersions[0];
  const y = pack.score.stopHypotheses[0];
  const z = pack.score.missingFeatureCandidates[0];
  return ReconstructionCardSchema.parse({
    originallyIntended: originallyIntended(pack),
    stoppedBecause: y?.summary ?? "Insufficient evidence to explain the stall; last-commit age is the only signal.",
    mostLikelyMissingFeature: z?.name ?? "Unknown (no TODOs, enhancement issues, or unmerged feature branches)",
    architectureFrom: pack.score.architectureFrom,
    architectureTo: pack.score.architectureTo,
    completenessPercent: pack.score.percent,
    completenessFormula: pack.score.formula,
    completenessCounts: pack.score.counts,
    transitionNote: pack.score.transitionNote,
    evidenceIds: [
      ...(y?.evidenceIds ?? []),
      ...(z?.evidenceIds ?? []),
      latest ? `readme:${latest.hash}` : null,
      first ? `readme:${first.hash}` : null,
    ].filter((x): x is string => Boolean(x)),
    confidence: y && z ? 0.7 : 0.4,
    citations: [
      ...(y
        ? [{ id: y.evidenceIds[0] ?? "stop", kind: "stop", summary: y.summary }]
        : []),
      ...(z
        ? [{ id: z.evidenceIds[0] ?? "missing", kind: "missing", summary: `Candidate ${z.name} from ${z.sources.join(", ")}` }]
        : []),
    ],
    evolutionSummary: summarizeTimeline(pack.evolution.timeline),
    revivalSummary: pack.evolution.revival.summary,
    revivalPreserve: pack.evolution.revival.preserve,
    revivalDiscard: pack.evolution.revival.discard,
  });
}

export async function gatherEvidence(options: ReconstructOptions): Promise<{
  pack: EvidencePack;
  repoPath: string;
  ref: GitHubRepoRef | null;
}> {
  const progress = options.progress;
  let ref: GitHubRepoRef | null = null;
  let repoPath: string;
  progress?.tick("Checkout");
  if (options.localPath) {
    repoPath = resolve(options.localPath);
    progress?.info(`using local clone ${repoPath}`);
    if (options.githubUrl) ref = parseGitHubUrl(options.githubUrl);
  } else if (options.githubUrl) {
    ref = parseGitHubUrl(options.githubUrl);
    repoPath = workdirClonePath(options.workdir, ref.owner, ref.repo);
    progress?.info(`cloning ${ref.cloneUrl} → ${repoPath}`);
    await cloneRepo(ref.cloneUrl, repoPath);
    progress?.info(`clone complete`);
  } else {
    throw new Error("reconstruct requires a GitHub URL or --local <path>");
  }

  progress?.tick("Git collectors");
  progress?.info("collecting commits, branches, READMEs, TODOs, deps, tags");
  const local = await collectLocal(repoPath, options.now);
  progress?.info(
    `collectors: commits=${local.commits.commits.length} branches=${local.branches.length} todos=${local.todos.length} tags=${local.tags.length}`,
  );
  let github: GitHubSnapshot | null = null;
  let githubWarning: string | null = null;
  progress?.tick("GitHub GraphQL");
  if (ref) {
    const token = await resolveGithubToken();
    if (!token) {
      githubWarning = "No GITHUB_TOKEN / GH_TOKEN / gh auth token; skipped GraphQL.";
      progress?.warn(githubWarning);
    } else {
      try {
        progress?.info(`GraphQL ${ref.owner}/${ref.repo}`);
        github = await fetchGithubSnapshot(ref.owner, ref.repo, token, {
          fetchImpl: options.fetchImpl,
          progress,
        });
        local.identities = collectIdentities(local.commits.commits, github.mentionableUsers);
        progress?.info(
          `GraphQL done: issues=${github.issues.length} PRs=${github.pullRequests.length} discussions=${github.discussions.length}`,
        );
      } catch (error) {
        githubWarning = error instanceof Error ? error.message : String(error);
        progress?.warn(`GraphQL failed: ${githubWarning}`);
      }
    }
  } else {
    githubWarning = "Local reconstruct; skipped GraphQL.";
    progress?.info(githubWarning);
  }

  progress?.tick("Score completeness");
  const score = scoreEvidence(local, github);
  progress?.info(`${score.percent}% complete (${score.architectureFrom} → ${score.architectureTo})`);
  const pack: EvidencePack = {
    source: {
      owner: ref?.owner ?? null,
      repo: ref?.repo ?? null,
      url: ref?.url ?? null,
      clonePath: repoPath,
      collectedAt: (options.now ?? new Date()).toISOString(),
    },
    local,
    github,
    githubWarning,
    score,
    evolution: buildEvolution(local, github, score),
  };
  return { pack, repoPath, ref };
}

export async function writeOutputs(
  outDir: string,
  pack: EvidencePack,
  card: ReconstructionCard,
  extras?: {
    research?: ResearchScratch;
    brief?: EvidenceBrief;
    externalRefs?: ExternalRef[];
  },
): Promise<void> {
  await Bun.$`mkdir -p ${outDir}`.quiet();
  await Bun.write(`${outDir}/evidence.json`, JSON.stringify(pack, null, 2));
  await Bun.write(`${outDir}/reconstruction.json`, JSON.stringify(card, null, 2));
  await Bun.write(`${outDir}/reconstruction.md`, renderMarkdown(card, pack));
  const name = repoNameFromPack(pack.source.owner, pack.source.repo, pack.source.clonePath.split("/").pop() ?? "unknown");
  await Bun.write(`${outDir}/evolution.json`, JSON.stringify(pack.evolution, null, 2));
  await Bun.write(`${outDir}/evolution.md`, renderEvolutionMarkdown(pack.evolution, name));
  if (extras?.brief) {
    await Bun.write(`${outDir}/brief.json`, JSON.stringify(extras.brief, null, 2));
  }
  const refs = extras?.research?.externalRefs ?? extras?.externalRefs;
  if (refs?.length) {
    await Bun.write(`${outDir}/external-refs.json`, JSON.stringify(refs, null, 2));
  }
  if (extras?.research) {
    await Bun.write(`${outDir}/research.md`, extras.research.narrative);
  }
}

export async function reconstruct(options: ReconstructOptions): Promise<{
  pack: EvidencePack;
  card: ReconstructionCard;
  printed: string;
}> {
  const progress = options.progress ?? createProgress();
  const wired = { ...options, progress };
  progress.begin(options.collectorsOnly ? 7 : 8);
  try {
    const { pack, repoPath } = await gatherEvidence(wired);
    progress.tick("Condense brief");
    const brief = condenseEvidence(pack);
    progress.info(`brief condensed (${JSON.stringify(brief).length} chars)`);
    let card: ReconstructionCard;
    let research: ResearchScratch | undefined;
    if (options.collectorsOnly) {
      progress.tick("Assemble card");
      progress.info("collectors-only: skipping xAI");
      card = reconstructCard(pack);
    } else {
      const apiKey = requireXaiKey();
      const fetchImpl = options.fetchImpl ?? fetch;
      progress.tick("xAI research");
      research = await runResearchPass(apiKey, pack, repoPath, fetchImpl as XaiFetch, brief, progress);
      progress.info(
        `research notes ${research.narrative.length} chars, ${research.externalRefs.length} external refs`,
      );
      progress.tick("xAI card");
      progress.info(`card pass (text.format json_schema, ${XAI_MODEL})`);
      card = await runCardPass(apiKey, pack, research, fetchImpl as XaiFetch, brief, progress);
    }
    progress.tick("Write outputs");
    await writeOutputs(options.outDir, pack, card, {
      research,
      brief,
      externalRefs: research ? undefined : collectExternalRefs(pack),
    });
    progress.info(`wrote ${options.outDir}/reconstruction.json and companion files`);
    progress.finish("Done");
    const name = repoNameFromPack(pack.source.owner, pack.source.repo, pack.source.clonePath.split("/").pop() ?? "unknown");
    const printed = [renderCard(card), "", renderEvolutionTree(pack.evolution, name)].join("\n");
    return { pack, card, printed };
  } catch (error) {
    progress.warn(error instanceof Error ? error.message : String(error));
    progress.finish("Failed");
    throw error;
  }
}

export async function reprintCard(dir: string): Promise<string> {
  const jsonFile = Bun.file(`${dir}/reconstruction.json`);
  if (!(await jsonFile.exists())) {
    throw new Error(
      `No reconstruction.json in ${dir}. Run \`everyprojectmove reconstruct <github-url> --out ${dir}\` first.`,
    );
  }
  const card = ReconstructionCardSchema.parse(await jsonFile.json());
  const parts = [renderCard(card)];
  const evoFile = Bun.file(`${dir}/evolution.json`);
  if (await evoFile.exists()) {
    const story = EvolutionStorySchema.parse(await evoFile.json());
    const evidence = Bun.file(`${dir}/evidence.json`);
    let name = "unknown";
    if (await evidence.exists()) {
      const pack = (await evidence.json()) as EvidencePack;
      name = repoNameFromPack(pack.source.owner, pack.source.repo, name);
    }
    parts.push("", renderEvolutionTree(story, name));
  }
  return parts.join("\n");
}
