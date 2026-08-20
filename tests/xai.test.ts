import { describe, expect, test } from "bun:test";
import { ReconstructionCardSchema } from "../src/schema.ts";
import { lockComputedFields, lockEvolutionFields } from "../src/xai/card.ts";
import { createResponse, extractFunctionCalls, extractOutputText, parseJsonFromText } from "../src/xai/client.ts";
import { describeToolItem, parseSseData } from "../src/xai/stream.ts";
import { runCardPass } from "../src/xai/card.ts";
import { researchTools, runResearchPass, MAX_TURNS } from "../src/xai/research.ts";
import type { EvidencePack } from "../src/types.ts";
import researchToolcall from "./fixtures/xai-research-toolcall.json";
import researchFinal from "./fixtures/xai-research-final.json";
import cardJson from "./fixtures/xai-card.json";

const pack = {
  source: {
    owner: "acme",
    repo: "abandoned-toy",
    url: "https://github.com/acme/abandoned-toy",
    clonePath: "/tmp/fake",
    collectedAt: "2026-08-18T00:00:00.000Z",
  },
  local: {
    commits: {
      commits: [
        {
          hash: "abc",
          authoredAt: "2024-01-15T12:00:00Z",
          authorName: "Ada Example",
          authorEmail: "ada@example.com",
          subject: "got a new job, pausing this for now",
        },
      ],
      lastCommitAt: "2024-01-15T12:00:00Z",
      stallDays: 580,
      cadenceDays: 20,
      rewriteSubjects: [],
      lifeLanguage: [
        {
          hash: "abc",
          authoredAt: "2024-01-15T12:00:00Z",
          authorName: "Ada Example",
          authorEmail: "ada@example.com",
          subject: "got a new job, pausing this for now",
        },
      ],
    },
    branches: [
      { name: "main", shortName: "main", isDefault: true, isMerged: true, aheadCount: 0, lastSubject: "pause", tipAuthoredAt: "2024-01-15T12:00:00Z" },
      { name: "feat/oauth", shortName: "feat/oauth", isDefault: false, isMerged: false, aheadCount: 1, lastSubject: "wip", tipAuthoredAt: "2024-01-16T12:00:00Z" },
    ],
    defaultBranch: "main",
    readmeVersions: [
      {
        hash: "r2",
        authoredAt: "2023-03-04T12:00:00Z",
        subject: "hono",
        path: "README.md",
        excerpt: "# ToyTodo\n\nHono-based Todo API with planned OAuth.\n\n## Features\n- Todo CRUD\n- Users\n\n## Roadmap\n- OAuth login\n- GraphQL API\n- Team workspaces\n",
        title: "ToyTodo",
      },
    ],
    dependencies: { first: [], head: [], added: ["hono"], removed: ["express"], samples: [] },
    todos: [{ id: "todo:src/auth.js:1", path: "src/auth.js", line: 1, text: "// TODO: implement OAuth login", kind: "TODO" as const }],
    abandoned: [],
    identities: [{ name: "Ada Example", emails: ["ada@example.com"], logins: [], commitCount: 9 }],
    tags: [],
    trackedFiles: ["src/auth.js", "README.md"],
    deleted: [],
    activity: { authors: [], dropOffs: [] },
  },
  github: null,
  githubWarning: "skipped",
  score: {
    percent: 33,
    formula: "N = round(100 * 2 / max(5 + 0 + 1, 1))",
    counts: { claimed: 5, present: 2, stubsUnmatched: 0, unmerged: 1 },
    claimed: [],
    present: [],
    stubsUnmatched: [],
    unmergedBranches: [],
    architectureFrom: "Express",
    architectureTo: "Hono",
    transitionNote: "dependency family change",
    stopHypotheses: [
      { rank: 1, label: "author-stated-pause", summary: "new job", evidenceIds: ["commit:abc"] },
    ],
    missingFeatureCandidates: [
      { name: "OAuth login", score: 8, sources: ["todo", "unmerged-branch"], evidenceIds: ["todo:src/auth.js:1"] },
    ],
  },
  evolution: {
    timeline: [
      {
        id: "event:origin:2023-01-02:original-architecture",
        at: "2023-01-02T12:00:00Z",
        year: 2023,
        kind: "origin",
        label: "Original architecture",
        summary: "Express REST",
        evidenceIds: ["commit:abc"],
        source: "collector",
      },
      {
        id: "event:stall:2024-01-15:development-stops",
        at: "2024-01-15T12:00:00Z",
        year: 2024,
        kind: "stall",
        label: "Development stops",
        summary: "got a new job",
        evidenceIds: ["commit:abc"],
        source: "collector",
      },
    ],
    roadmap: [
      {
        name: "OAuth login",
        status: "in_progress",
        sources: ["todo", "branch"],
        evidenceIds: ["todo:src/auth.js:1", "branch:feat/oauth"],
      },
    ],
    revival: {
      preserve: [],
      discard: [],
      summary: "Run without --collectors-only for revival recommendations.",
    },
  },
} satisfies EvidencePack;

describe("xAI client helpers", () => {
  test("extracts function calls and output text from recorded JSON", () => {
    const calls = extractFunctionCalls(researchToolcall as never);
    expect(calls).toHaveLength(1);
    expect(calls[0].name).toBe("query_evidence");
    const text = extractOutputText(researchFinal as never);
    expect(text).toContain("externalRefs");
    const parsed = parseJsonFromText(text) as { narrative: string };
    expect(parsed.narrative).toContain("OAuth");
  });

  test("parses Responses SSE tool events", () => {
    const web = parseSseData(
      `data: ${JSON.stringify({ type: "response.output_item.added", item: { type: "web_search_call", query: "prosemirror stall" } })}`,
    );
    expect(web?.type).toBe("response.output_item.added");
    expect(describeToolItem(web!.item!)).toContain("web_search");
    expect(parseSseData("data: [DONE]")).toBeNull();
  });

  test("createResponse streams tool calls live from SSE", async () => {
    const logs: string[] = [];
    const progress = {
      begin() {},
      tick() {},
      info(message: string) {
        logs.push(message);
      },
      warn() {},
      finish() {},
    };
    const events = [
      {
        type: "response.output_item.added",
        item: { type: "web_search_call", query: "prosemirror abandoned" },
      },
      {
        type: "response.output_item.done",
        item: { type: "web_search_call", query: "prosemirror abandoned" },
      },
      {
        type: "response.output_item.added",
        item: { type: "function_call", call_id: "c1", name: "query_evidence", arguments: "" },
      },
      {
        type: "response.completed",
        response: researchToolcall,
      },
    ];
    const sse = `${events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("")}data: [DONE]\n\n`;
    const response = await createResponse(
      "xai-test",
      { input: "x" },
      async () => new Response(sse, { headers: { "Content-Type": "text/event-stream" } }),
      { progress },
    );
    expect(response.id).toBe("resp_research_1");
    expect(logs.some((l) => l.includes("tool →") && l.includes("web_search"))).toBe(true);
    expect(logs.some((l) => l.includes("tool ✓") && l.includes("web_search"))).toBe(true);
    expect(logs.some((l) => l.includes("query_evidence"))).toBe(true);
  });
});

describe("xAI research tools", () => {
  test("enables web_search, x_search and local functions; skips interpreter and image generation", () => {
    const tools = researchTools(pack);
    const types = tools.map((t) => (t as { type: string }).type);
    const names = tools.map((t) => (t as { name?: string }).name);
    expect(types).toContain("web_search");
    expect(types).toContain("x_search");
    expect(types).not.toContain("code_interpreter");
    expect(types).not.toContain("image_generation");
    expect(names).toContain("query_evidence");
    expect(names).toContain("get_github_item");
    expect(names).toContain("grep_repo");
    expect(names).toContain("git_show");
    expect(names).toContain("list_tree");
    const xSearch = tools.find((t) => (t as { type: string }).type === "x_search") as {
      from_date?: string;
      to_date?: string;
    };
    expect(xSearch.from_date).toBe("2024-01-15");
  });
});

describe("xAI research + card with recorded fetch", () => {
  test("research loop executes local tools then card json_schema", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as {
        previous_response_id?: string;
        text?: { format?: { type: string; name?: string } };
        stream?: boolean;
        tools?: { type: string }[];
        input?: unknown;
      };
      expect(body.stream).toBe(true);
      calls.push(body.text?.format?.type ?? (body.previous_response_id ? "research-followup" : "research"));
      if (!body.text?.format && !body.previous_response_id) {
        expect(JSON.stringify(body.input)).toContain("Condensed evidence");
        expect(JSON.stringify(body.input)).not.toContain("I started a feat/oauth branch");
        expect(body.tools?.some((t) => t.type === "web_search")).toBe(true);
      }
      if (body.text?.format?.type === "json_schema") {
        expect(body.text.format.name).toBe("reconstruction_card");
        return new Response(JSON.stringify(cardJson), { status: 200 });
      }
      if (body.previous_response_id) {
        return new Response(JSON.stringify(researchFinal), { status: 200 });
      }
      return new Response(JSON.stringify(researchToolcall), { status: 200 });
    };

    const scratch = await runResearchPass("xai-test", pack, process.cwd(), fetchImpl);
    expect(scratch.narrative).toContain("OAuth");
    expect(scratch.externalRefs[0].url).toContain("example.com");

    const card = await runCardPass("xai-test", pack, scratch, fetchImpl);
    expect(card.completenessPercent).toBe(33);
    expect(card.architectureFrom).toBe("Express");
    expect(card.architectureTo).toBe("Hono");
    expect(card.mostLikelyMissingFeature.toLowerCase()).toContain("oauth");
    expect(calls).toContain("json_schema");
  });

  test("research omits tools on the last turn and caps at MAX_TURNS", async () => {
    const payloads: { tools?: unknown; previous_response_id?: string }[] = [];
    await runResearchPass("xai-test", pack, process.cwd(), async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { tools?: unknown; previous_response_id?: string };
      payloads.push(body);
      return new Response(JSON.stringify(researchToolcall), { status: 200 });
    });
    expect(payloads).toHaveLength(MAX_TURNS);
    expect(payloads[0].tools).toBeDefined();
    expect(payloads[MAX_TURNS - 1].tools).toBeUndefined();
  });

  test("lockComputedFields overwrites invented completeness", () => {
    const invented = ReconstructionCardSchema.parse({
      originallyIntended: "A world platform",
      stoppedBecause: "burnout",
      mostLikelyMissingFeature: "OAuth login",
      architectureFrom: "made-up",
      architectureTo: "made-up",
      completenessPercent: 99,
      completenessFormula: "vibes",
      completenessCounts: { claimed: 1, present: 1, stubsUnmatched: 0, unmerged: 0 },
      evidenceIds: [],
      confidence: 1,
      citations: [],
      evolutionSummary: "",
      revivalSummary: "",
      revivalPreserve: [],
      revivalDiscard: [],
    });
    const locked = lockComputedFields(invented, pack);
    expect(locked.completenessPercent).toBe(33);
    expect(locked.architectureFrom).toBe("Express");
    expect(locked.architectureTo).toBe("Hono");
    expect(locked.completenessFormula).toBe(pack.score.formula);
  });

  test("lockEvolutionFields merges research fork/security and drops invented rewrites", async () => {
    const scratch = await runResearchPass("xai-test", pack, process.cwd(), async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { previous_response_id?: string };
      if (body.previous_response_id) {
        return new Response(JSON.stringify(researchFinal), { status: 200 });
      }
      return new Response(JSON.stringify(researchToolcall), { status: 200 });
    });
    expect(scratch.externalEvolutionEvents.some((e) => e.kind === "fork")).toBe(true);

    const card = ReconstructionCardSchema.parse({
      originallyIntended: "A Hono Todo API",
      stoppedBecause: "paused",
      mostLikelyMissingFeature: "OAuth login",
      architectureFrom: "Express",
      architectureTo: "Hono",
      completenessPercent: 33,
      completenessFormula: pack.score.formula,
      completenessCounts: pack.score.counts,
      evidenceIds: ["todo:src/auth.js:1"],
      confidence: 0.8,
      citations: [],
      evolutionSummary: "Express to Hono then stall.",
      revivalSummary: "Keep Hono; drop GraphQL stub.",
      revivalPreserve: [
        { item: "Hono stack", reason: "A→B already happened", evidenceIds: ["commit:abc"] },
      ],
      revivalDiscard: [
        { item: "GraphQL stub", reason: "never shipped", evidenceIds: ["todo:src/auth.js:1"] },
      ],
    });
    const story = lockEvolutionFields(card, pack, scratch);
    expect(story.timeline.some((e) => e.kind === "origin" && e.source === "collector")).toBe(true);
    expect(story.timeline.some((e) => e.kind === "fork" && e.source === "research")).toBe(true);
    expect(story.timeline.some((e) => e.kind === "security")).toBe(true);
    expect(story.timeline.some((e) => e.label === "Invented rewrite")).toBe(false);
    expect(story.roadmap).toEqual(pack.evolution.roadmap);
    expect(story.revival.preserve[0].item).toBe("Hono stack");
    expect(story.revival.preserve[0].evidenceIds.length).toBeGreaterThan(0);
  });
});
