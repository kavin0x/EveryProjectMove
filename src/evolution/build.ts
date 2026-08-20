import { extractReadmeFeatures, featureKey } from "../score.ts";
import type {
  CompletenessScore,
  EvolutionStory,
  GitHubSnapshot,
  LocalEvidence,
  RoadmapItem,
  RoadmapItemSource,
  RoadmapItemStatus,
  TimelineEvent,
  TimelineEventKind,
} from "../types.ts";

export const COLLECTORS_REVIVAL_PLACEHOLDER =
  "Run without --collectors-only for revival recommendations.";

export const TIMELINE_CAP = 30;
const ROADMAP_CAP = 40;

const RESEARCH_KINDS = new Set<TimelineEventKind>(["fork", "security", "community"]);

const STATUS_RANK: Record<RoadmapItemStatus, number> = {
  shipped: 5,
  rejected: 4,
  in_progress: 3,
  abandoned: 2,
  planned: 1,
};

function yearOf(iso: string): number {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return 0;
  return new Date(t).getUTCFullYear();
}

function event(
  kind: TimelineEventKind,
  at: string,
  label: string,
  summary: string,
  evidenceIds: string[],
  source: TimelineEvent["source"] = "collector",
): TimelineEvent {
  return {
    id: `event:${kind}:${at.slice(0, 10)}:${label.slice(0, 40).replace(/\s+/g, "-").toLowerCase()}`,
    at,
    year: yearOf(at),
    kind,
    label,
    summary,
    evidenceIds,
    source,
  };
}

function laterIso(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

function earlierIso(a?: string, b?: string): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return Date.parse(a) <= Date.parse(b) ? a : b;
}

export function buildTimeline(
  local: LocalEvidence,
  github: GitHubSnapshot | null,
  score: CompletenessScore,
): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const oldest = local.commits.commits.at(-1);
  const originAt = github?.createdAt ?? oldest?.authoredAt;
  if (originAt && oldest) {
    const firstReadme = local.readmeVersions[0];
    const arch = score.architectureFrom;
    events.push(
      event(
        "origin",
        oldest.authoredAt,
        "Original architecture",
        firstReadme?.title
          ? `${firstReadme.title}${arch ? ` (${arch})` : ""}`
          : oldest.subject,
        [`commit:${oldest.hash}`],
      ),
    );
  }

  for (const c of local.commits.rewriteSubjects) {
    events.push(
      event("rewrite", c.authoredAt, "Major rewrite", c.subject, [`commit:${c.hash}`]),
    );
  }

  for (const sample of local.dependencies.samples) {
    if (sample.added.length === 0 && sample.removed.length === 0) continue;
    const bits: string[] = [];
    if (sample.removed.length) bits.push(`removed ${sample.removed.join(", ")}`);
    if (sample.added.length) bits.push(`added ${sample.added.join(", ")}`);
    events.push(
      event(
        "dep-shift",
        sample.authoredAt || oldest?.authoredAt || "",
        "Dependency shift",
        bits.join("; "),
        [`commit:${sample.hash}`],
      ),
    );
  }

  let prevTitle: string | null = null;
  for (const v of local.readmeVersions) {
    if (prevTitle && v.title && v.title !== prevTitle) {
      events.push(
        event(
          "roadmap-milestone",
          v.authoredAt,
          "README rewrite",
          `${prevTitle} → ${v.title}`,
          [`readme:${v.hash}`],
        ),
      );
    }
    prevTitle = v.title ?? prevTitle;
  }

  for (const rel of github?.releases ?? []) {
    if (!rel.createdAt) continue;
    events.push(
      event(
        "release",
        rel.createdAt,
        "Release",
        rel.name ? `${rel.tagName} (${rel.name})` : rel.tagName,
        [`release:${rel.tagName}`],
      ),
    );
  }
  for (const tag of local.tags) {
    if (!tag.taggedAt) continue;
    if (github?.releases.some((r) => r.tagName === tag.name)) continue;
    events.push(
      event(
        "release",
        tag.taggedAt,
        "Tag",
        tag.subject ? `${tag.name}: ${tag.subject}` : tag.name,
        [`tag:${tag.name}`],
      ),
    );
  }

  for (const drop of local.activity.dropOffs) {
    events.push(
      event(
        "maintainer-change",
        drop.lastCommitAt,
        `${drop.name} leaves`,
        `${drop.name} last committed ${drop.silentDaysBeforeStall} days before the stall (${Math.round(drop.share * 100)}% of commits)`,
        [`identity:${drop.email}`],
      ),
    );
  }

  for (const c of local.commits.lifeLanguage) {
    events.push(
      event("stall", c.authoredAt, "Development stops", c.subject, [`commit:${c.hash}`]),
    );
  }

  if (github?.isArchived) {
    events.push(
      event(
        "archived",
        github.pushedAt ?? github.createdAt,
        "Repository archived",
        "GitHub repository is archived",
        ["github:archived"],
      ),
    );
  }

  const last = local.commits.commits[0];
  if (
    last &&
    local.commits.stallDays !== null &&
    local.commits.stallDays > 180 &&
    !local.commits.lifeLanguage.some((c) => c.hash === last.hash)
  ) {
    events.push(
      event(
        "stall",
        last.authoredAt,
        "Development stalls",
        `Last commit ${local.commits.stallDays} days ago`,
        [`commit:${last.hash}`],
      ),
    );
  }

  return capTimeline(dedupeTimeline(events));
}

function dedupeKey(e: TimelineEvent): string {
  return `${e.kind}|${e.at.slice(0, 10)}|${e.label.toLowerCase()}`;
}

export function dedupeTimeline(events: TimelineEvent[]): TimelineEvent[] {
  const seen = new Map<string, TimelineEvent>();
  for (const e of events) {
    const key = dedupeKey(e);
    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, e);
      continue;
    }
    if (existing.source === "collector" && e.source === "research") continue;
    if (existing.source === "research" && e.source === "collector") seen.set(key, e);
  }
  return [...seen.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.label.localeCompare(b.label));
}

const KEEP_KINDS = new Set<TimelineEventKind>([
  "origin",
  "rewrite",
  "dep-shift",
  "maintainer-change",
  "stall",
  "archived",
  "fork",
  "security",
  "community",
]);

export function capTimeline(events: TimelineEvent[], cap = TIMELINE_CAP): TimelineEvent[] {
  if (events.length <= cap) return events;
  const keep = events.filter((e) => KEEP_KINDS.has(e.kind));
  const rest = events.filter((e) => !KEEP_KINDS.has(e.kind));
  const room = Math.max(0, cap - keep.length);
  return [...keep, ...rest.slice(0, room)].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at) || a.label.localeCompare(b.label),
  );
}

type DraftItem = {
  name: string;
  sources: Set<RoadmapItemSource>;
  evidenceIds: Set<string>;
  firstSeenAt?: string;
  lastSignalAt?: string;
  statusHints: RoadmapItemStatus[];
};

function bump(
  map: Map<string, DraftItem>,
  name: string,
  source: RoadmapItemSource,
  evidenceId: string,
  status: RoadmapItemStatus,
  at?: string | null,
): void {
  const key = featureKey(name);
  if (!key) return;
  const existing = map.get(key);
  if (existing) {
    existing.sources.add(source);
    existing.evidenceIds.add(evidenceId);
    existing.statusHints.push(status);
    if (name.length > existing.name.length) existing.name = name;
    existing.firstSeenAt = earlierIso(existing.firstSeenAt, at ?? undefined);
    existing.lastSignalAt = laterIso(existing.lastSignalAt, at ?? undefined);
  } else {
    map.set(key, {
      name,
      sources: new Set([source]),
      evidenceIds: new Set([evidenceId]),
      firstSeenAt: at ?? undefined,
      lastSignalAt: at ?? undefined,
      statusHints: [status],
    });
  }
}

function resolveStatus(hints: RoadmapItemStatus[]): RoadmapItemStatus {
  let best: RoadmapItemStatus = "planned";
  for (const h of hints) {
    if (STATUS_RANK[h] > STATUS_RANK[best]) best = h;
  }
  return best;
}

export function buildRoadmap(
  local: LocalEvidence,
  github: GitHubSnapshot | null,
  score: CompletenessScore,
): RoadmapItem[] {
  const map = new Map<string, DraftItem>();
  const presentKeys = new Set(score.present.map((p) => featureKey(p.name)));
  const stubPaths = new Set(
    local.abandoned.filter((a) => a.reason !== "file never imported").map((a) => a.path),
  );

  for (const v of local.readmeVersions) {
    for (const f of extractReadmeFeatures(v.excerpt, `readme:${v.hash}`)) {
      bump(map, f.name, "readme", f.evidenceId, "planned", v.authoredAt);
    }
  }

  for (const p of score.present) {
    bump(map, p.name, "readme", `present:${p.path}`, "shipped");
  }

  for (const issue of github?.issues ?? []) {
    const labels = issue.labels.join(" ").toLowerCase();
    const enhancement =
      /enhancement|feature|feat/.test(labels) || /^(add|implement|support|feat)[:\s]/i.test(issue.title);
    if (!enhancement) continue;
    const name = issue.title.replace(/^(add|implement|support|feat)[:\s]+/i, "").trim();
    const open = issue.state === "OPEN";
    const status: RoadmapItemStatus = presentKeys.has(featureKey(name))
      ? "shipped"
      : open
        ? "planned"
        : "abandoned";
    bump(map, name, "issue", `issue:${issue.number}`, status, issue.closedAt ?? issue.createdAt);
  }

  for (const pr of github?.pullRequests ?? []) {
    if (pr.state !== "CLOSED" || pr.mergedAt) continue;
    bump(map, pr.title, "pr", `pr:${pr.number}`, "rejected", pr.closedAt ?? pr.createdAt);
  }

  for (const b of local.branches.filter((x) => !x.isDefault && !x.isMerged && x.aheadCount > 0)) {
    const m = b.shortName.match(/^(?:feat|feature|wip)\/(.+)$/i);
    const name = m ? m[1].replace(/[-_]/g, " ") : b.shortName;
    bump(map, name, "branch", `branch:${b.shortName}`, "in_progress", b.tipAuthoredAt);
  }

  const todoPaths = new Set<string>();
  for (const todo of local.todos) {
    if (todoPaths.has(todo.path)) continue;
    todoPaths.add(todo.path);
    const name = todo.path.split("/").pop()?.replace(/\.[^.]+$/, "") ?? todo.path;
    const abandonedStub = stubPaths.has(todo.path);
    const hasBranch = local.branches.some(
      (b) =>
        !b.isMerged &&
        b.aheadCount > 0 &&
        featureKey(b.shortName) === featureKey(name),
    );
    const status: RoadmapItemStatus = hasBranch || !abandonedStub ? "in_progress" : "abandoned";
    bump(map, name, "todo", todo.id, status);
  }

  for (const hit of local.abandoned.filter((a) => a.reason !== "file never imported")) {
    const name = hit.path.split("/").pop()?.replace(/\.[^.]+$/, "") ?? hit.path;
    const hasBranch = local.branches.some(
      (b) =>
        !b.isMerged &&
        b.aheadCount > 0 &&
        (featureKey(b.shortName) === featureKey(name) || b.shortName.toLowerCase().includes(name.toLowerCase())),
    );
    if (hasBranch) continue;
    bump(map, name, "todo", hit.id, "abandoned");
  }

  for (const del of local.deleted) {
    const base = del.path.split("/").pop()?.replace(/\.[^.]+$/, "") ?? del.path;
    const match = [...map.values()].find((d) => featureKey(d.name) === featureKey(base));
    if (match) bump(map, match.name, "deleted", del.id, "abandoned", del.authoredAt);
    else bump(map, base, "deleted", del.id, "abandoned", del.authoredAt);
  }

  const items: RoadmapItem[] = [...map.values()].map((d) => ({
    name: d.name,
    status: presentKeys.has(featureKey(d.name)) ? "shipped" : resolveStatus(d.statusHints),
    sources: [...d.sources],
    evidenceIds: [...d.evidenceIds],
    firstSeenAt: d.firstSeenAt,
    lastSignalAt: d.lastSignalAt,
  }));

  items.sort((a, b) => {
    const order = STATUS_RANK[b.status] - STATUS_RANK[a.status];
    if (order !== 0) return order;
    return a.name.localeCompare(b.name);
  });
  return items.slice(0, ROADMAP_CAP);
}

export function emptyRevival(): EvolutionStory["revival"] {
  return {
    preserve: [],
    discard: [],
    summary: COLLECTORS_REVIVAL_PLACEHOLDER,
  };
}

export function buildEvolution(
  local: LocalEvidence,
  github: GitHubSnapshot | null,
  score: CompletenessScore,
): EvolutionStory {
  return {
    timeline: buildTimeline(local, github, score),
    roadmap: buildRoadmap(local, github, score),
    revival: emptyRevival(),
  };
}

export function summarizeTimeline(timeline: TimelineEvent[]): string {
  if (timeline.length === 0) return "Insufficient history to reconstruct an evolutionary arc.";
  const origin = timeline.find((e) => e.kind === "origin");
  const rewrite = timeline.find((e) => e.kind === "rewrite");
  const stall = timeline.find((e) => e.kind === "stall");
  const parts = [
    origin ? `Started as ${origin.summary}.` : null,
    rewrite ? `Later: ${rewrite.summary}.` : null,
    stall ? `Then ${stall.summary}.` : ` spanning ${timeline[0].year}–${timeline[timeline.length - 1].year}.`,
  ].filter(Boolean);
  return parts.join(" ");
}

export function mergeResearchEvents(
  collector: TimelineEvent[],
  research: TimelineEvent[],
): TimelineEvent[] {
  const extras: TimelineEvent[] = [];
  for (const e of research) {
    const kind = e.kind;
    if (!RESEARCH_KINDS.has(kind)) continue;
    if (!e.at || !e.label) continue;
    extras.push({
      ...e,
      year: e.year || yearOf(e.at),
      source: "research",
      evidenceIds: e.evidenceIds?.length ? e.evidenceIds : [],
    });
  }
  return capTimeline(dedupeTimeline([...collector.filter((e) => e.source === "collector"), ...extras]));
}
