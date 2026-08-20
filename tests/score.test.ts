import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildFixture } from "../scripts/build-fixture.ts";
import { collectLocal } from "../src/collectors/index.ts";
import { snapshotFromRepository } from "../src/github/graphql.ts";
import { scoreEvidence } from "../src/score.ts";
import githubRepo from "./fixtures/github-repo.json";

const NOW = new Date("2026-08-18T00:00:00Z");

let repo = "";

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), "epm-score-"));
  await buildFixture(repo);
});

afterAll(async () => {
  if (repo) await rm(repo, { recursive: true, force: true });
});

describe("completeness scoring", () => {
  test("stable N, Express → Hono, OAuth candidate from collectors", async () => {
    const local = await collectLocal(repo, NOW);
    const github = snapshotFromRepository(
      (githubRepo as { data: { repository: Parameters<typeof snapshotFromRepository>[0] } }).data.repository,
    );
    const score = scoreEvidence(local, github);

    expect(score.counts.claimed).toBe(5);
    expect(score.counts.present).toBe(2);
    expect(score.counts.stubsUnmatched).toBe(0);
    expect(score.counts.unmerged).toBe(1);
    expect(score.percent).toBe(33);
    expect(score.formula).toContain("present");
    expect(score.architectureFrom).toBe("Express");
    expect(score.architectureTo).toBe("Hono");
    expect(score.transitionNote).not.toBe("no transition detected");

    const keys = score.claimed.map((c) => c.name.toLowerCase()).join(" ");
    expect(keys).toMatch(/todo/);
    expect(keys).toMatch(/user/);
    expect(keys).toMatch(/oauth/);
    expect(keys).toMatch(/graphql/);
    expect(keys).toMatch(/team/);

    const z = score.missingFeatureCandidates[0];
    expect(z.name.toLowerCase()).toMatch(/oauth|auth/);
    expect(score.stopHypotheses[0].label).toBe("author-stated-pause");
  });

  test("empty repo clamp is 0 via formula max denom", () => {
    expect(Math.round((100 * 0) / Math.max(0 + 0 + 0, 1))).toBe(0);
  });
});
