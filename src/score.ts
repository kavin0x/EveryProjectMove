import type {
  BranchRecord,
  ClaimedFeature,
  CompletenessScore,
  EvidencePack,
  GitHubSnapshot,
  LocalEvidence,
  MissingFeatureCandidate,
  PresentFeature,
  StopHypothesis,
} from "./types.ts";

const FEATURE_HEADING = /^(features?|roadmap|planned|coming soon|todos?|plan|next)\b/i;
const LIST_ITEM = /^\s*(?:[-*]|\d+\.)\s+(?:\*\*)?(.+?)(?:\*\*)?\s*$/;

const FAMILIES: { name: string; pkgs: string[] }[] = [
  { name: "Express", pkgs: ["express"] },
  { name: "Hono", pkgs: ["hono"] },
  { name: "Fastify", pkgs: ["fastify"] },
  { name: "Koa", pkgs: ["koa"] },
  { name: "Next.js", pkgs: ["next"] },
  { name: "SvelteKit", pkgs: ["@sveltejs/kit"] },
  { name: "GraphQL", pkgs: ["graphql", "@apollo/server", "apollo-server", "apollo-server-express"] },
  { name: "tRPC", pkgs: ["@trpc/server"] },
  { name: "Prisma", pkgs: ["prisma", "@prisma/client"] },
  { name: "Drizzle", pkgs: ["drizzle-orm"] },
];

const SYNONYMS: Record<string, string[]> = {
  oauth: ["oauth", "auth", "authentication", "login", "signin"],
  auth: ["oauth", "auth", "authentication", "login"],
  graphql: ["graphql", "gql"],
  todo: ["todo", "todos", "task", "tasks"],
  user: ["user", "users", "account", "accounts"],
  team: ["team", "teams", "workspace", "workspaces"],
  rest: ["rest", "http", "api"],
};

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function expand(tokens: string[]): Set<string> {
  const out = new Set<string>();
  for (const t of tokens) {
    out.add(t);
    for (const [key, syns] of Object.entries(SYNONYMS)) {
      if (syns.includes(t) || key === t) {
        for (const s of syns) out.add(s);
        out.add(key);
      }
    }
  }
  return out;
}

function featureKey(name: string): string {
  const tokens = tokenize(name);
  const preferred = tokens.find((t) =>
    ["oauth", "graphql", "todo", "todos", "user", "users", "team", "teams", "auth"].includes(t),
  );
  if (preferred === "todos") return "todo";
  if (preferred === "users") return "user";
  if (preferred === "teams") return "team";
  if (preferred === "auth") return "oauth";
  if (preferred) return preferred;
  return tokens.slice(0, 3).join(" ") || name.toLowerCase();
}

function extractReadmeFeatures(excerpt: string, evidenceId: string): ClaimedFeature[] {
  const lines = excerpt.split("\n");
  let inSection = false;
  const features: ClaimedFeature[] = [];
  for (const line of lines) {
    const heading = line.match(/^#{1,3}\s+(.*)$/);
    if (heading) {
      inSection = FEATURE_HEADING.test(heading[1].trim());
      continue;
    }
    if (!inSection) continue;
    const item = line.match(LIST_ITEM);
    if (!item) continue;
    const name = item[1].replace(/[`*_]/g, "").trim();
    if (name.length < 2) continue;
    features.push({
      id: `claimed:readme:${featureKey(name)}`,
      name,
      source: "readme",
      evidenceId,
    });
  }
  return features;
}

function extractIssueFeatures(github: GitHubSnapshot | null): ClaimedFeature[] {
  if (!github) return [];
  const out: ClaimedFeature[] = [];
  for (const issue of github.issues) {
    const labels = issue.labels.map((l) => l.toLowerCase());
    const enhancement =
      labels.some((l) => /enhancement|feature|feat/.test(l)) ||
      /^(add|implement|support|feat)[:\s]/i.test(issue.title);
    if (!enhancement) continue;
    out.push({
      id: `claimed:issue:${issue.number}`,
      name: issue.title.replace(/^(add|implement|support|feat)[:\s]+/i, "").trim(),
      source: "issue",
      evidenceId: `issue:${issue.number}`,
    });
  }
  return out;
}

function extractBranchFeatures(branches: BranchRecord[]): ClaimedFeature[] {
  const out: ClaimedFeature[] = [];
  for (const b of branches.filter((x) => !x.isDefault && !x.isMerged)) {
    const m = b.shortName.match(/^(?:feat|feature|wip)\/(.+)$/i);
    const name = m ? m[1].replace(/[-_]/g, " ") : null;
    if (!name) continue;
    out.push({
      id: `claimed:branch:${b.shortName}`,
      name,
      source: "branch",
      evidenceId: `branch:${b.shortName}`,
    });
  }
  return out;
}

function dedupeFeatures(features: ClaimedFeature[]): ClaimedFeature[] {
  const map = new Map<string, ClaimedFeature>();
  for (const f of features) {
    const key = featureKey(f.name);
    if (!map.has(key)) map.set(key, { ...f, name: key === f.name ? f.name : f.name });
  }
  return [...map.values()];
}

function matchesFeature(featureName: string, path: string): boolean {
  const feat = expand(tokenize(featureName));
  const pathTokens = expand(tokenize(path.replace(/\.[^.]+$/, "")));
  for (const t of feat) {
    if (t.length >= 3 && pathTokens.has(t)) return true;
    if (t.length >= 3 && path.toLowerCase().includes(t)) return true;
  }
  return false;
}

function detectFamilies(pkgNames: string[]): string[] {
  const set = new Set(pkgNames.map((n) => n.toLowerCase()));
  return FAMILIES.filter((f) => f.pkgs.some((p) => set.has(p))).map((f) => f.name);
}

function architectureTransition(local: LocalEvidence): {
  from: string;
  to: string;
  note?: string;
} {
  const firstPkgs = local.dependencies.first.flatMap((m) => m.names);
  const headPkgs = local.dependencies.head.flatMap((m) => m.names);
  const firstFam = detectFamilies(firstPkgs);
  const headFam = detectFamilies(headPkgs);
  const readmeFirst = local.readmeVersions[0]?.title ?? "";
  const readmeLast = local.readmeVersions[local.readmeVersions.length - 1]?.title ?? "";
  const readmeChanged = Boolean(readmeFirst && readmeLast && readmeFirst !== readmeLast);

  const fromFam = firstFam.find((f) => !headFam.includes(f));
  const toFam = headFam.find((f) => !firstFam.includes(f));
  if (fromFam && toFam) {
    return {
      from: fromFam,
      to: toFam,
      note: readmeChanged
        ? `dependency family change and README rewrite (${readmeFirst} → ${readmeLast})`
        : "dependency family change",
    };
  }
  if (toFam && firstFam.length === 0) {
    const current = toFam;
    return { from: current, to: current, note: "no transition detected" };
  }
  const current = headFam[0] ?? firstFam[0] ?? "current";
  return { from: current, to: current, note: "no transition detected" };
}

function stopHypotheses(local: LocalEvidence, github: GitHubSnapshot | null): StopHypothesis[] {
  const hyps: StopHypothesis[] = [];
  if (local.commits.lifeLanguage.length) {
    const c = local.commits.lifeLanguage[0];
    hyps.push({
      rank: 1,
      label: "author-stated-pause",
      summary: `Author stated a pause in commit ${c.hash.slice(0, 7)}: "${c.subject}"`,
      evidenceIds: local.commits.lifeLanguage.map((x) => `commit:${x.hash}`),
    });
  }
  const maintainerIssues =
    github?.issues.filter((i) =>
      /looking for (a )?maintainer|seeking maintainer|unmaintained|help wanted/i.test(
        `${i.title}\n${i.body ?? ""}`,
      ),
    ) ?? [];
  if (maintainerIssues.length) {
    hyps.push({
      rank: 2,
      label: "looking-for-maintainer",
      summary: `Issue #${maintainerIssues[0].number}: ${maintainerIssues[0].title}`,
      evidenceIds: maintainerIssues.map((i) => `issue:${i.number}`),
    });
  }
  if (github?.isArchived) {
    hyps.push({
      rank: 3,
      label: "archived",
      summary: "GitHub repository is archived",
      evidenceIds: ["github:archived"],
    });
  }
  if (local.commits.stallDays !== null && local.commits.stallDays > 365) {
    hyps.push({
      rank: 4,
      label: "stalled-over-a-year",
      summary: `Last commit ${local.commits.stallDays} days ago (${local.commits.lastCommitAt})`,
      evidenceIds: local.commits.commits[0] ? [`commit:${local.commits.commits[0].hash}`] : [],
    });
  } else if (local.commits.stallDays !== null && local.commits.stallDays > 180) {
    hyps.push({
      rank: 5,
      label: "stalled-over-six-months",
      summary: `Last commit ${local.commits.stallDays} days ago`,
      evidenceIds: local.commits.commits[0] ? [`commit:${local.commits.commits[0].hash}`] : [],
    });
  }
  if (local.dependencies.removed.length && local.commits.stallDays && local.commits.stallDays > 90) {
    hyps.push({
      rank: 6,
      label: "stack-shift-then-silence",
      summary: `Dependencies removed (${local.dependencies.removed.join(", ")}) then stall`,
      evidenceIds: ["deps:removed"],
    });
  }
  hyps.sort((a, b) => a.rank - b.rank);
  return hyps;
}

function missingCandidates(
  claimed: ClaimedFeature[],
  present: PresentFeature[],
  local: LocalEvidence,
  github: GitHubSnapshot | null,
  unmerged: BranchRecord[],
): MissingFeatureCandidate[] {
  const presentKeys = new Set(present.map((p) => featureKey(p.name)));
  const map = new Map<string, MissingFeatureCandidate>();

  const bump = (name: string, source: string, evidenceId: string, weight = 1) => {
    const key = featureKey(name);
    if (presentKeys.has(key)) return;
    const existing = map.get(key);
    if (existing) {
      existing.score += weight;
      if (!existing.sources.includes(source)) existing.sources.push(source);
      if (!existing.evidenceIds.includes(evidenceId)) existing.evidenceIds.push(evidenceId);
    } else {
      map.set(key, {
        name,
        score: weight,
        sources: [source],
        evidenceIds: [evidenceId],
      });
    }
  };

  for (const f of claimed) {
    if (!presentKeys.has(featureKey(f.name))) bump(f.name, f.source, f.evidenceId, 2);
  }
  const todoPaths = new Set<string>();
  for (const todo of local.todos) {
    if (todoPaths.has(todo.path)) continue;
    todoPaths.add(todo.path);
    const name = todo.path.split("/").pop()?.replace(/\.[^.]+$/, "") ?? todo.path;
    bump(name, "todo", todo.id, 3);
  }
  for (const b of unmerged) {
    const m = b.shortName.match(/^(?:feat|feature|wip)\/(.+)$/i);
    bump(m ? m[1].replace(/[-_]/g, " ") : b.shortName, "unmerged-branch", `branch:${b.shortName}`, 3);
  }
  for (const issue of github?.issues.filter((i) => i.state === "OPEN") ?? []) {
    if (/enhancement|feature|feat/.test(issue.labels.join(" ").toLowerCase()) || /^(add|implement)/i.test(issue.title)) {
      bump(issue.title, "open-issue", `issue:${issue.number}`, 2);
    }
  }
  return [...map.values()].sort(
    (a, b) => b.sources.length - a.sources.length || b.score - a.score || a.name.localeCompare(b.name),
  );
}

export function scoreEvidence(local: LocalEvidence, github: GitHubSnapshot | null): CompletenessScore {
  const latestReadme = local.readmeVersions[local.readmeVersions.length - 1];
  const readmeFeatures = latestReadme
    ? extractReadmeFeatures(latestReadme.excerpt, `readme:${latestReadme.hash}`)
    : [];
  const claimed = dedupeFeatures([
    ...readmeFeatures,
    ...extractIssueFeatures(github),
    ...extractBranchFeatures(local.branches),
  ]);

  const unmerged = local.branches.filter((b) => !b.isDefault && !b.isMerged && b.aheadCount > 0);
  const stubFiles = new Set(
    local.abandoned.filter((a) => a.reason !== "file never imported").map((a) => a.path),
  );
  for (const t of local.todos) {
    if (t.kind === "NotImplemented" || t.kind === "TODO_ERROR") stubFiles.add(t.path);
  }

  return scoreWithFiles(local, github, claimed, unmerged, stubFiles, local.trackedFiles);
}

/** Exposed for tests that supply the tracked file list. */
export function scoreWithFiles(
  local: LocalEvidence,
  github: GitHubSnapshot | null,
  claimed: ClaimedFeature[],
  unmerged: BranchRecord[],
  stubFiles: Set<string>,
  trackedFiles?: string[],
): CompletenessScore {
  const files = trackedFiles ?? inferTrackedFiles(local);
  const present: PresentFeature[] = [];
  const claimedUsed = new Set<string>();

  for (const feature of claimed) {
    const key = featureKey(feature.name);
    const match = files.find((path) => {
      if (!/\.(js|ts|tsx|mjs|cjs|py)$/.test(path)) return false;
      if (/\.test\.|\.spec\./.test(path)) return false;
      return matchesFeature(feature.name, path) && !stubFiles.has(path);
    });
    if (match) {
      const hasTests = files.some(
        (p) => /\.(test|spec)\./.test(p) && matchesFeature(feature.name, p),
      );
      present.push({ name: feature.name, path: match, hasTests });
      claimedUsed.add(key);
    }
  }

  const stubsUnmatched = local.abandoned.filter((a) => {
    if (a.reason === "file never imported") return false;
    if (stubFiles.has(a.path) === false) return false;
    return !claimed.some((c) => matchesFeature(c.name, a.path));
  });

  const claimedN = claimed.length;
  const presentN = present.length;
  const stubsU = stubsUnmatched.length;
  const unmergedN = unmerged.length;
  const denom = Math.max(claimedN + stubsU + unmergedN, 1);
  let percent = Math.round((100 * presentN) / denom);

  const empty = files.length === 0 && claimedN === 0;
  const everyClaimedHasTests =
    claimedN > 0 && presentN === claimedN && present.every((p) => p.hasTests) && stubsU === 0 && unmergedN === 0;
  if (empty) percent = 0;
  else if (everyClaimedHasTests) percent = 100;
  else percent = Math.min(95, Math.max(5, percent));

  const arch = architectureTransition(local);
  const formula = `N = round(100 * present / max(claimed + stubs_unmatched + unmerged, 1)) = round(100 * ${presentN} / max(${claimedN} + ${stubsU} + ${unmergedN}, 1))`;

  return {
    percent,
    formula,
    counts: {
      claimed: claimedN,
      present: presentN,
      stubsUnmatched: stubsU,
      unmerged: unmergedN,
    },
    claimed,
    present,
    stubsUnmatched,
    unmergedBranches: unmerged,
    architectureFrom: arch.from,
    architectureTo: arch.to,
    transitionNote: arch.note,
    stopHypotheses: stopHypotheses(local, github),
    missingFeatureCandidates: missingCandidates(claimed, present, local, github, unmerged),
  };
}

function inferTrackedFiles(local: LocalEvidence): string[] {
  if (local.trackedFiles?.length) return local.trackedFiles;
  const set = new Set<string>();
  for (const t of local.todos) set.add(t.path);
  for (const a of local.abandoned) set.add(a.path);
  for (const m of local.dependencies.head) set.add(m.path);
  if (local.readmeVersions.length) set.add(local.readmeVersions[local.readmeVersions.length - 1].path);
  return [...set];
}

export function scorePack(pack: Omit<EvidencePack, "score">, trackedFiles?: string[]): CompletenessScore {
  return scoreEvidence(
    trackedFiles ? { ...pack.local, trackedFiles } : pack.local,
    pack.github,
  );
}

export { featureKey, extractReadmeFeatures, detectFamilies };
