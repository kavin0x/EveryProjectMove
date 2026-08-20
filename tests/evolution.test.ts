import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildFixture } from "../scripts/build-fixture.ts";
import { collectLocal } from "../src/collectors/index.ts";
import { buildRoadmap, buildTimeline, mergeResearchEvents } from "../src/evolution/build.ts";
import { snapshotFromRepository } from "../src/github/graphql.ts";
import { scoreEvidence } from "../src/score.ts";
import githubRepo from "./fixtures/github-repo.json";
import type { TimelineEvent } from "../src/types.ts";

const NOW = new Date("2026-08-18T00:00:00Z");

let repo = "";

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), "epm-evo-"));
  await buildFixture(repo);
});

afterAll(async () => {
  if (repo) await rm(repo, { recursive: true, force: true });
});

describe("evolutionary timeline and roadmap", () => {
  test("collector timeline has origin, Express→Hono rewrite, maintainer drop-off, stall", async () => {
    const local = await collectLocal(repo, NOW);
    const score = scoreEvidence(local, null);
    const timeline = buildTimeline(local, null, score);
    expect(timeline.some((e) => e.kind === "origin")).toBe(true);
    expect(timeline.some((e) => e.kind === "rewrite" && /hono/i.test(e.summary))).toBe(true);
    expect(timeline.some((e) => e.kind === "dep-shift")).toBe(true);
    expect(timeline.some((e) => e.kind === "maintainer-change" && /Bob/i.test(e.label))).toBe(true);
    expect(timeline.some((e) => e.kind === "stall")).toBe(true);
    expect(timeline.every((e) => e.source === "collector")).toBe(true);
    const years = new Set(timeline.map((e) => e.year));
    expect(years.has(2021)).toBe(true);
    expect(years.has(2023)).toBe(true);
    expect(years.has(2024)).toBe(true);
  });

  test("roadmap: OAuth in_progress, GraphQL abandoned, shipped present features", async () => {
    const local = await collectLocal(repo, NOW);
    const github = snapshotFromRepository(
      (githubRepo as { data: { repository: Parameters<typeof snapshotFromRepository>[0] } }).data.repository,
    );
    const score = scoreEvidence(local, github);
    const roadmap = buildRoadmap(local, github, score);
    const oauth = roadmap.find((r) => /oauth/i.test(r.name));
    expect(oauth?.status).toBe("in_progress");
    expect(oauth?.sources).toContain("branch");
    const gql = roadmap.find((r) => /graphql/i.test(r.name));
    expect(gql?.status).toBe("abandoned");
    expect(roadmap.some((r) => r.status === "shipped" && /todo|user/i.test(r.name))).toBe(true);
  });

  test("mergeResearchEvents keeps collector events and drops invented rewrites", () => {
    const collector: TimelineEvent[] = [
      {
        id: "event:origin:2021-03-02:original-architecture",
        at: "2021-03-02T12:00:00Z",
        year: 2021,
        kind: "origin",
        label: "Original architecture",
        summary: "Express",
        evidenceIds: ["commit:a"],
        source: "collector",
      },
    ];
    const research: TimelineEvent[] = [
      {
        id: "research:fork:2025",
        at: "2025-06-01T00:00:00Z",
        year: 2025,
        kind: "fork",
        label: "Community fork",
        summary: "fork appears",
        evidenceIds: ["https://example.com/fork"],
        source: "research",
      },
      {
        id: "research:rewrite:fake",
        at: "2023-01-01T00:00:00Z",
        year: 2023,
        kind: "rewrite",
        label: "Invented rewrite",
        summary: "nope",
        evidenceIds: ["https://example.com/nope"],
        source: "research",
      },
    ];
    const merged = mergeResearchEvents(collector, research);
    expect(merged.some((e) => e.kind === "origin")).toBe(true);
    expect(merged.some((e) => e.kind === "fork")).toBe(true);
    expect(merged.some((e) => e.label === "Invented rewrite")).toBe(false);
  });
});
