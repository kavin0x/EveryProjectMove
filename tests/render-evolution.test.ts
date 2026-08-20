import { describe, expect, test } from "bun:test";
import { renderEvolutionMarkdown, renderEvolutionTree } from "../src/render-evolution.ts";
import type { EvolutionStory } from "../src/types.ts";

const story: EvolutionStory = {
  timeline: [
    {
      id: "e1",
      at: "2021-03-02T12:00:00Z",
      year: 2021,
      kind: "origin",
      label: "Original architecture",
      summary: "Express REST API",
      evidenceIds: ["commit:a"],
      source: "collector",
    },
    {
      id: "e2",
      at: "2023-03-04T12:00:00Z",
      year: 2023,
      kind: "rewrite",
      label: "Major rewrite",
      summary: "migrate HTTP layer from Express to Hono",
      evidenceIds: ["commit:b"],
      source: "collector",
    },
    {
      id: "e3",
      at: "2024-01-15T12:00:00Z",
      year: 2024,
      kind: "stall",
      label: "Development stops",
      summary: "got a new job, pausing this for now",
      evidenceIds: ["commit:c"],
      source: "collector",
    },
  ],
  roadmap: [
    {
      name: "OAuth login",
      status: "in_progress",
      sources: ["todo", "branch"],
      evidenceIds: ["todo:src/auth.js:1"],
    },
    {
      name: "GraphQL API",
      status: "abandoned",
      sources: ["readme", "todo"],
      evidenceIds: ["abandoned:src/graphql.js:stub"],
    },
  ],
  revival: {
    preserve: [{ item: "Hono HTTP layer", reason: "A→B already landed", evidenceIds: ["commit:b"] }],
    discard: [{ item: "GraphQL stub", reason: "never wired", evidenceIds: ["abandoned:src/graphql.js:stub"] }],
    summary: "Keep the Hono rewrite; finish OAuth; drop the GraphQL stub.",
  },
};

describe("evolution year tree", () => {
  test("groups events by year with arrows", () => {
    const tree = renderEvolutionTree(story, "toytodo");
    expect(tree).toContain("Repository: toytodo");
    expect(tree).toContain("2021");
    expect(tree).toContain(" └─ Original architecture (Express REST API)");
    expect(tree).toContain("      ↓");
    expect(tree).toContain("2023");
    expect(tree).toContain("Major rewrite");
    expect(tree).toContain("2024");
    expect(tree).toContain("Development stops");
  });

  test("markdown includes roadmap and revival Q&A", () => {
    const md = renderEvolutionMarkdown(story, "toytodo");
    expect(md).toContain("## Intended roadmap");
    expect(md).toContain("OAuth login — in_progress");
    expect(md).toContain("GraphQL API — abandoned");
    expect(md).toContain("If I wanted to revive this project today");
    expect(md).toContain("### Preserve");
    expect(md).toContain("Hono HTTP layer");
    expect(md).toContain("### Throw away");
    expect(md).toContain("GraphQL stub");
  });
});
