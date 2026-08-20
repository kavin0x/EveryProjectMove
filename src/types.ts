import type { CompletenessCounts } from "./schema.ts";

export type EvidenceItem = {
  id: string;
  kind: string;
  summary: string;
  path?: string;
  line?: number;
  extra?: Record<string, unknown>;
};

export type CommitRecord = {
  hash: string;
  authoredAt: string;
  authorName: string;
  authorEmail: string;
  subject: string;
};

export type CommitHistory = {
  commits: CommitRecord[];
  lastCommitAt: string | null;
  stallDays: number | null;
  cadenceDays: number | null;
  rewriteSubjects: CommitRecord[];
  lifeLanguage: CommitRecord[];
};

export type BranchRecord = {
  name: string;
  shortName: string;
  isDefault: boolean;
  isMerged: boolean;
  aheadCount: number;
  lastSubject: string | null;
  tipAuthoredAt: string | null;
};

export type ReadmeVersion = {
  hash: string;
  authoredAt: string;
  subject: string;
  path: string;
  excerpt: string;
  title: string | null;
};

export type DepManifest = {
  path: string;
  kind: string;
  names: string[];
  raw: string;
};

export type DepSample = {
  hash: string;
  authoredAt: string;
  names: string[];
  added: string[];
  removed: string[];
};

export type DependencyShift = {
  first: DepManifest[];
  head: DepManifest[];
  added: string[];
  removed: string[];
  samples: DepSample[];
};

export type TodoHit = {
  id: string;
  path: string;
  line: number;
  text: string;
  kind: "TODO" | "FIXME" | "XXX" | "NotImplemented" | "TODO_ERROR";
};

export type AbandonedHit = {
  id: string;
  path: string;
  reason: string;
  excerpt: string;
};

export type Identity = {
  name: string;
  emails: string[];
  logins: string[];
  commitCount: number;
};

export type TagRecord = {
  name: string;
  hash: string;
  subject: string | null;
  taggedAt: string | null;
};

export type DeletedFile = {
  id: string;
  path: string;
  hash: string;
  authoredAt: string;
  subject: string;
};

export type AuthorYearCount = {
  year: number;
  count: number;
};

export type AuthorActivity = {
  name: string;
  email: string;
  commitCount: number;
  firstCommitAt: string;
  lastCommitAt: string;
  byYear: AuthorYearCount[];
};

export type MaintainerDropOff = {
  name: string;
  email: string;
  lastCommitAt: string;
  silentDaysBeforeStall: number;
  share: number;
};

export type ActivityReport = {
  authors: AuthorActivity[];
  dropOffs: MaintainerDropOff[];
};

export type TimelineEventKind =
  | "origin"
  | "rewrite"
  | "dep-shift"
  | "release"
  | "maintainer-change"
  | "stall"
  | "archived"
  | "fork"
  | "security"
  | "community"
  | "roadmap-milestone";

export type TimelineEvent = {
  id: string;
  at: string;
  year: number;
  kind: TimelineEventKind;
  label: string;
  summary: string;
  evidenceIds: string[];
  source: "collector" | "research";
};

export type RoadmapItemStatus = "shipped" | "in_progress" | "planned" | "abandoned" | "rejected";

export type RoadmapItemSource = "readme" | "issue" | "pr" | "branch" | "todo" | "deleted";

export type RoadmapItem = {
  name: string;
  status: RoadmapItemStatus;
  sources: RoadmapItemSource[];
  evidenceIds: string[];
  firstSeenAt?: string;
  lastSignalAt?: string;
};

export type RevivalItem = {
  item: string;
  reason: string;
  evidenceIds: string[];
};

export type EvolutionStory = {
  timeline: TimelineEvent[];
  roadmap: RoadmapItem[];
  revival: {
    preserve: RevivalItem[];
    discard: RevivalItem[];
    summary: string;
  };
};

export type ClaimedFeature = {
  id: string;
  name: string;
  source: "readme" | "issue" | "branch";
  evidenceId: string;
};

export type PresentFeature = {
  name: string;
  path: string;
  hasTests: boolean;
};

export type StopHypothesis = {
  rank: number;
  label: string;
  summary: string;
  evidenceIds: string[];
};

export type MissingFeatureCandidate = {
  name: string;
  score: number;
  sources: string[];
  evidenceIds: string[];
};

export type CompletenessScore = {
  percent: number;
  formula: string;
  counts: CompletenessCounts;
  claimed: ClaimedFeature[];
  present: PresentFeature[];
  stubsUnmatched: AbandonedHit[];
  unmergedBranches: BranchRecord[];
  architectureFrom: string;
  architectureTo: string;
  transitionNote?: string;
  stopHypotheses: StopHypothesis[];
  missingFeatureCandidates: MissingFeatureCandidate[];
};

export type GraphQLIssue = {
  number: number;
  title: string;
  body: string | null;
  state: string;
  createdAt: string;
  closedAt: string | null;
  labels: string[];
  comments: { body: string; author: string | null }[];
};

export type GraphQLPullRequest = {
  number: number;
  title: string;
  body: string | null;
  state: string;
  createdAt: string;
  closedAt: string | null;
  mergedAt: string | null;
  labels: string[];
  comments: { body: string; author: string | null }[];
};

export type GraphQLDiscussion = {
  title: string;
  body: string | null;
  createdAt: string;
  comments: { body: string }[];
};

export type GraphQLRelease = {
  name: string | null;
  tagName: string;
  description: string | null;
  createdAt: string | null;
};

export type GitHubSnapshot = {
  name: string;
  description: string | null;
  isArchived: boolean;
  isDisabled: boolean;
  createdAt: string;
  pushedAt: string | null;
  issues: GraphQLIssue[];
  pullRequests: GraphQLPullRequest[];
  discussions: GraphQLDiscussion[];
  releases: GraphQLRelease[];
  mentionableUsers: { login: string; name: string | null }[];
  truncated: {
    issues: boolean;
    pullRequests: boolean;
    discussions: boolean;
  };
};

export type LocalEvidence = {
  commits: CommitHistory;
  branches: BranchRecord[];
  defaultBranch: string;
  readmeVersions: ReadmeVersion[];
  dependencies: DependencyShift;
  todos: TodoHit[];
  abandoned: AbandonedHit[];
  identities: Identity[];
  tags: TagRecord[];
  trackedFiles: string[];
  deleted: DeletedFile[];
  activity: ActivityReport;
};

export type EvidencePack = {
  source: {
    owner: string | null;
    repo: string | null;
    url: string | null;
    clonePath: string;
    collectedAt: string;
  };
  local: LocalEvidence;
  github: GitHubSnapshot | null;
  githubWarning: string | null;
  score: CompletenessScore;
  evolution: EvolutionStory;
};
