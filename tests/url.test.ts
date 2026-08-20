import { describe, expect, test } from "bun:test";
import { parseGitHubUrl } from "../src/github/url.ts";

describe("parseGitHubUrl", () => {
  test("https, git, and ssh forms", () => {
    expect(parseGitHubUrl("https://github.com/acme/abandoned-toy").repo).toBe("abandoned-toy");
    expect(parseGitHubUrl("https://github.com/acme/abandoned-toy.git").owner).toBe("acme");
    expect(parseGitHubUrl("git@github.com:acme/abandoned-toy.git").url).toBe(
      "https://github.com/acme/abandoned-toy",
    );
  });

  test("rejects non-GitHub URLs", () => {
    expect(() => parseGitHubUrl("https://gitlab.com/acme/toy")).toThrow(/Not a GitHub repo URL/);
  });
});
