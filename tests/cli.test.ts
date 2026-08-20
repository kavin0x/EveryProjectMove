import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildFixture } from "../scripts/build-fixture.ts";
import { main } from "../src/cli.ts";
import { reprintCard } from "../src/reconstruct.ts";

let repo = "";
let out = "";

beforeAll(async () => {
  repo = await mkdtemp(join(tmpdir(), "epm-cli-repo-"));
  out = await mkdtemp(join(tmpdir(), "epm-cli-out-"));
  await buildFixture(repo);
});

afterAll(async () => {
  await rm(repo, { recursive: true, force: true });
  await rm(out, { recursive: true, force: true });
});

describe("CLI", () => {
  test("reconstruct --local writes evidence and card from collectors", async () => {
    const logs: string[] = [];
    const orig = console.log;
    console.log = (...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    };
    try {
      await main(["reconstruct", "--local", repo, "--out", out, "--collectors-only"]);
    } finally {
      console.log = orig;
    }
    const printed = logs.join("\n");
    expect(printed).toContain("Project originally intended to:");
    expect(printed).toContain("The unfinished implementation is:");
    expect(printed).toMatch(/\d+% complete/);
    expect(printed).toContain("Express → Hono");

    const evidence = await Bun.file(join(out, "evidence.json")).json();
    const card = await Bun.file(join(out, "reconstruction.json")).json();
    expect(evidence.score.percent).toBe(card.completenessPercent);
    expect(card.completenessPercent).toBe(33);
    expect(await Bun.file(join(out, "reconstruction.md")).exists()).toBe(true);
    expect(await Bun.file(join(out, "brief.json")).exists()).toBe(true);
    expect(await Bun.file(join(out, "evolution.json")).exists()).toBe(true);
    expect(await Bun.file(join(out, "evolution.md")).exists()).toBe(true);
    const evolution = await Bun.file(join(out, "evolution.json")).json();
    expect(evolution.timeline.some((e: { kind: string }) => e.kind === "rewrite")).toBe(true);
    expect(card.evolutionSummary).toBeTruthy();
  });

  test("reconstruct prints progress logs to stderr", async () => {
    const chunks: string[] = [];
    const orig = process.stderr.write;
    process.stderr.write = ((chunk: string | Uint8Array) => {
      chunks.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString());
      return orig.call(process.stderr, chunk);
    }) as typeof process.stderr.write;
    const origLog = console.log;
    console.log = () => {};
    try {
      await main(["reconstruct", "--local", repo, "--out", out, "--collectors-only"]);
    } finally {
      process.stderr.write = orig;
      console.log = origLog;
    }
    const text = chunks.join("");
    expect(text).toContain("Checkout");
    expect(text).toContain("using local clone");
    expect(text).toContain("Git collectors");
    expect(text).toContain("collectors-only: skipping xAI");
    expect(text).toContain("Write outputs");
  });

  test("reconstruct --quiet suppresses progress", async () => {
    const chunks: string[] = [];
    const orig = process.stderr.write;
    process.stderr.write = ((chunk: string | Uint8Array) => {
      chunks.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString());
      return orig.call(process.stderr, chunk);
    }) as typeof process.stderr.write;
    const origLog = console.log;
    console.log = () => {};
    try {
      await main(["reconstruct", "--local", repo, "--out", out, "--collectors-only", "--quiet"]);
    } finally {
      process.stderr.write = orig;
      console.log = origLog;
    }
    expect(chunks.join("")).not.toContain("Git collectors");
  });

  test("card reprints last reconstruction", async () => {
    const text = await reprintCard(out);
    expect(text).toContain("Project originally intended to:");
    expect(text).toContain("33% complete");
  });

  test("unknown command fails clearly", async () => {
    expect(main(["nope"])).rejects.toThrow(/Unknown command/);
  });

  test("reconstruct without --collectors-only requires XAI_API_KEY", async () => {
    const prev = process.env.XAI_API_KEY;
    delete process.env.XAI_API_KEY;
    try {
      expect(main(["reconstruct", "--local", repo, "--out", out])).rejects.toThrow(/XAI_API_KEY/);
    } finally {
      if (prev === undefined) delete process.env.XAI_API_KEY;
      else process.env.XAI_API_KEY = prev;
    }
  });
});
