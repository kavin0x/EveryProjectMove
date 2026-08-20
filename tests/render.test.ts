import { describe, expect, test } from "bun:test";
import { renderCard, renderMarkdown } from "../src/render.ts";
import { ReconstructionCardSchema } from "../src/schema.ts";
import type { EvidencePack } from "../src/types.ts";

const card = ReconstructionCardSchema.parse({
  originallyIntended: "A Hono Todo API with planned OAuth",
  stoppedBecause: "Author got a new job and paused",
  mostLikelyMissingFeature: "OAuth login",
  architectureFrom: "Express",
  architectureTo: "Hono",
  completenessPercent: 33,
  completenessFormula: "N = round(100 * 2 / max(5 + 0 + 1, 1))",
  completenessCounts: {
    claimed: 5,
    present: 2,
    stubsUnmatched: 0,
    unmerged: 1,
  },
  evidenceIds: ["todo:src/auth.js:1"],
  confidence: 0.8,
  citations: [
    { id: "todo:src/auth.js:1", kind: "todo", summary: "OAuth TODO" },
  ],
  evolutionSummary: "Express origin, Hono rewrite, then stall.",
  revivalSummary: "Keep Hono; drop unfinished GraphQL.",
  revivalPreserve: [],
  revivalDiscard: [],
});

const pack = {
  source: {
    owner: null,
    repo: null,
    url: null,
    clonePath: ".",
    collectedAt: "2026-08-18T00:00:00.000Z",
  },
  local: {
    commits: {
      commits: [],
      lastCommitAt: null,
      stallDays: null,
      cadenceDays: null,
      rewriteSubjects: [],
      lifeLanguage: [],
    },
    branches: [],
    defaultBranch: "main",
    readmeVersions: [],
    dependencies: { first: [], head: [], added: [], removed: [], samples: [] },
    todos: [],
    abandoned: [],
    identities: [],
    tags: [],
    trackedFiles: [],
    deleted: [],
    activity: { authors: [], dropOffs: [] },
  },
  github: null,
  githubWarning: null,
  score: {
    percent: 33,
    formula: card.completenessFormula,
    counts: card.completenessCounts,
    claimed: [],
    present: [],
    stubsUnmatched: [],
    unmergedBranches: [],
    architectureFrom: "Express",
    architectureTo: "Hono",
    stopHypotheses: [],
    missingFeatureCandidates: [],
  },
  evolution: {
    timeline: [
      {
        id: "event:origin:2023-01-02:original-architecture",
        at: "2023-01-02T12:00:00Z",
        year: 2023,
        kind: "origin",
        label: "Original architecture",
        summary: "Express REST API",
        evidenceIds: ["commit:abc"],
        source: "collector",
      },
    ],
    roadmap: [],
    revival: {
      preserve: [],
      discard: [],
      summary: "Run without --collectors-only for revival recommendations.",
    },
  },
} satisfies EvidencePack;

describe("reconstruction card layout", () => {
  test("matches the five fields verbatim", () => {
    const printed = renderCard(card);
    expect(printed).toBe(
      [
        "Project originally intended to:",
        "    A Hono Todo API with planned OAuth",
        "",
        "Development stopped because:",
        "    Author got a new job and paused",
        "",
        "Most likely missing feature:",
        "    OAuth login",
        "",
        "Architecture was transitioning from:",
        "    Express → Hono",
        "",
        "The unfinished implementation is:",
        "    33% complete",
      ].join("\n"),
    );
  });

  test("markdown includes appendix with formula", () => {
    const md = renderMarkdown(card, pack);
    expect(md).toContain("33% complete");
    expect(md).toContain("Evidence appendix");
    expect(md).toContain(card.completenessFormula);
    expect(md).toContain("Evolutionary arc");
    expect(md).toContain("evolution.md");
  });
});
