import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildFixture } from "../scripts/build-fixture.ts";
import { collectLocal } from "../src/collectors/index.ts";

const NOW = new Date("2026-08-18T00:00:00Z");

let repo = "";

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), "epm-toy-"));
  await buildFixture(repo);
});

afterAll(async () => {
  if (repo) await rm(repo, { recursive: true, force: true });
});

describe("local collectors on abandoned-toy", () => {
  test("commit history, stall, rewrite and life language", async () => {
    const local = await collectLocal(repo, NOW);
    expect(local.commits.commits.length).toBeGreaterThanOrEqual(8);
    expect(local.commits.commits.length).toBeLessThanOrEqual(15);
    expect(local.commits.lastCommitAt).toBeTruthy();
    expect(local.commits.stallDays).toBeGreaterThan(365);
    expect(local.commits.lifeLanguage.some((c) => /new job/i.test(c.subject))).toBe(true);
    expect(local.commits.rewriteSubjects.some((c) => /Hono|Express/i.test(c.subject))).toBe(true);
  });

  test("unmerged feat/oauth branch", async () => {
    const local = await collectLocal(repo, NOW);
    const oauth = local.branches.find((b) => b.shortName === "feat/oauth");
    expect(oauth).toBeTruthy();
    expect(oauth?.isMerged).toBe(false);
    expect(oauth?.aheadCount).toBeGreaterThan(0);
    expect(local.defaultBranch).toBe("main");
  });

  test("README v1 → v2", async () => {
    const local = await collectLocal(repo, NOW);
    expect(local.readmeVersions.length).toBeGreaterThanOrEqual(2);
    const titles = local.readmeVersions.map((r) => r.title);
    expect(titles[0]).toContain("Express");
    expect(titles[titles.length - 1]).toBe("ToyTodo");
  });

  test("deps shift Express → Hono", async () => {
    const local = await collectLocal(repo, NOW);
    expect(local.dependencies.first.flatMap((m) => m.names)).toContain("express");
    expect(local.dependencies.head.flatMap((m) => m.names)).toContain("hono");
    expect(local.dependencies.head.flatMap((m) => m.names)).not.toContain("express");
    expect(local.dependencies.removed).toContain("express");
    expect(local.dependencies.added).toContain("hono");
  });

  test("TODOs and NotImplementedError", async () => {
    const local = await collectLocal(repo, NOW);
    expect(local.todos.some((t) => t.path === "src/auth.js")).toBe(true);
    expect(local.todos.some((t) => /NotImplemented/i.test(t.text) && t.path === "src/graphql.js")).toBe(true);
    expect(local.abandoned.some((a) => a.path === "src/graphql.js")).toBe(true);
    expect(local.abandoned.some((a) => a.path === "src/auth.js")).toBe(true);
  });

  test("identity collapse", async () => {
    const local = await collectLocal(repo, NOW);
    expect(local.identities.length).toBe(2);
    expect(local.identities[0].name).toBe("Ada Example");
    expect(local.identities[0].emails).toContain("ada@example.com");
    expect(local.identities[0].commitCount).toBeGreaterThanOrEqual(7);
    expect(local.identities.some((i) => i.name === "Bob Example")).toBe(true);
  });

  test("deleted files and maintainer drop-off", async () => {
    const local = await collectLocal(repo, NOW);
    expect(local.deleted.some((d) => d.path === "src/legacy-express.js")).toBe(true);
    expect(local.activity.dropOffs.some((d) => d.name === "Bob Example")).toBe(true);
    expect(local.dependencies.samples.length).toBeGreaterThanOrEqual(2);
    expect(local.branches.find((b) => b.shortName === "feat/oauth")?.tipAuthoredAt).toBeTruthy();
  });
});
