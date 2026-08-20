import { describe, expect, test } from "bun:test";
import { fetchGithubSnapshot, snapshotFromRepository } from "../src/github/graphql.ts";
import githubRepo from "./fixtures/github-repo.json";

describe("GitHub GraphQL", () => {
  test("parses recorded repository JSON", () => {
    const repo = (githubRepo as { data: { repository: Parameters<typeof snapshotFromRepository>[0] } }).data
      .repository;
    const snap = snapshotFromRepository(repo);
    expect(snap.name).toBe("abandoned-toy");
    expect(snap.issues).toHaveLength(2);
    expect(snap.issues[0].title).toBe("Add OAuth login");
    expect(snap.issues[0].labels).toContain("enhancement");
    expect(snap.pullRequests[0].state).toBe("MERGED");
    expect(snap.discussions[0].title).toBe("Why Hono?");
    expect(snap.releases[0].tagName).toBe("v0.1.0");
    expect(snap.mentionableUsers[0].login).toBe("ada-example");
    expect(snap.truncated.issues).toBe(false);
  });

  test("paginates until caps and sets truncated", async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async (_url, init) => {
      calls += 1;
      const body = JSON.parse(String(init?.body)) as {
        variables: { afterIssues: string | null };
      };
      const after = body.variables.afterIssues;
      const nodes = Array.from({ length: 50 }, (_, i) => ({
        number: (after ? 50 : 0) + i + 1,
        title: `Issue ${(after ? 50 : 0) + i + 1}`,
        body: "",
        state: "OPEN",
        createdAt: "2024-01-01T00:00:00Z",
        closedAt: null,
        labels: { nodes: [] },
        comments: { nodes: [] },
      }));
      const hasNext = !after;
      const payload = {
        data: {
          repository: {
            name: "big",
            description: null,
            isArchived: false,
            isDisabled: false,
            createdAt: "2020-01-01T00:00:00Z",
            pushedAt: "2024-01-01T00:00:00Z",
            issues: {
              pageInfo: { hasNextPage: hasNext, endCursor: hasNext ? "page2" : null },
              nodes,
            },
            pullRequests: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [],
            },
            discussions: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
            releases: { nodes: [] },
            mentionableUsers: { nodes: [] },
          },
        },
      };
      return new Response(JSON.stringify(payload), { status: 200 });
    };

    const snap = await fetchGithubSnapshot("acme", "big", "token", {
      fetchImpl,
      caps: { issues: 50, pullRequests: 100, discussions: 50 },
    });
    expect(snap.issues).toHaveLength(50);
    expect(snap.truncated.issues).toBe(true);
    expect(calls).toBe(1);
  });
});
