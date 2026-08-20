import { describe, expect, test } from "bun:test";
import { createProgress, renderBar, silentProgress } from "../src/progress.ts";

describe("progress", () => {
  test("renderBar ascii and unicode", () => {
    expect(renderBar(0, 4, true)).toContain("[------------------------]");
    expect(renderBar(4, 4, true)).toContain("[########################]");
    expect(renderBar(2, 4, false)).toContain("█");
    expect(renderBar(2, 4, false)).toContain("░");
    expect(renderBar(1, 2, true)).toMatch(/ 50%/);
  });

  test("non-TTY writes step and log lines", () => {
    let t = 0;
    const chunks: string[] = [];
    const progress = createProgress({
      stream: { write: (c) => void chunks.push(c), isTTY: false },
      isTTY: false,
      now: () => {
        t += 1000;
        return t;
      },
    });
    progress.begin(2);
    progress.tick("Checkout");
    progress.info("using local clone");
    progress.warn("skipped GraphQL");
    progress.tick("Write outputs");
    progress.finish("Done");
    const text = chunks.join("");
    expect(text).toContain("starting 2 steps");
    expect(text).toContain("step 1/2  Checkout");
    expect(text).toContain("log  using local clone");
    expect(text).toContain("warn  skipped GraphQL");
    expect(text).toContain("step 2/2  Write outputs");
    expect(text).toContain("done  Done");
  });

  test("TTY redraws a bar and prints logs above it", () => {
    const chunks: string[] = [];
    const progress = createProgress({
      stream: { write: (c) => void chunks.push(c), isTTY: true },
      isTTY: true,
      ascii: true,
      now: () => 0,
    });
    progress.begin(2);
    progress.tick("Checkout");
    progress.info("cloned");
    progress.finish("Done");
    const text = chunks.join("");
    expect(text).toContain("\r");
    expect(text).toContain("\x1b[2K");
    expect(text).toContain("Checkout");
    expect(text).toContain("log  cloned");
    expect(text).toMatch(/#+/);
  });

  test("silentProgress is a no-op", () => {
    const p = silentProgress();
    p.begin(3);
    p.tick("x");
    p.info("y");
    p.warn("z");
    p.finish();
  });
});
