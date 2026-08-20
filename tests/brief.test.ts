import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { condenseEvidence, getGithubItem } from "../src/brief.ts";
import { collectLocal } from "../src/collectors/index.ts";
import { snapshotFromRepository } from "../src/github/graphql.ts";
import { scoreEvidence } from "../src/score.ts";
import { buildEvolution } from "../src/evolution/build.ts";
import { buildFixture } from "../scripts/build-fixture.ts";
import githubRepo from "./fixtures/github-repo.json";

const NOW = new Date("2026-08-18T00:00:00Z");

let repo = "";

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), "epm-brief-"));
  await buildFixture(repo);
});

afterAll(async () => {
  if (repo) await rm(repo, { recursive: true, force: true });
});

describe("condensed GitHub feed", () => {
  test("strips issue bodies and comments; get_github_item restores them", async () => {
    const local = await collectLocal(repo, NOW);
    const github = snapshotFromRepository(
      (githubRepo as { data: { repository: Parameters<typeof snapshotFromRepository>[0] } }).data.repository,
    );
    const score = scoreEvidence(local, github);
    const pack = {
      source: {
        owner: "acme",
        repo: "abandoned-toy",
        url: "https://github.com/acme/abandoned-toy",
        clonePath: repo,
        collectedAt: NOW.toISOString(),
      },
      local,
      github,
      githubWarning: null,
      score,
      evolution: buildEvolution(local, github, score),
    };
    const brief = condenseEvidence(pack);
    expect(brief.github).not.toBeNull();
    const issue = brief.github?.issues.find((i) => i.id === "issue:1");
    expect(issue?.title).toBe("Add OAuth login");
    expect(issue?.snippet).toContain("authorization-code");
    expect(JSON.stringify(brief.github)).not.toContain("I started a feat/oauth branch");
    expect(brief.local.identities[0]).not.toHaveProperty("emails");
    expect(brief.evolution.timeline.length).toBeGreaterThan(0);
    expect(brief.evolution.roadmap.length).toBeGreaterThan(0);

    const full = JSON.parse(getGithubItem(pack, "issue", 1)) as { comments: { body: string }[] };
    expect(full.comments[0].body).toContain("feat/oauth");
  });
});
