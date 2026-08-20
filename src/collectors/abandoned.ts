import { gitLines, gitOk, gitText } from "../git.ts";
import type { AbandonedHit } from "../types.ts";

const SKIP = /(\.git\/|node_modules\/|dist\/|coverage\/|\.lock$)/;

function isSource(path: string): boolean {
  return /\.(js|jsx|ts|tsx|mjs|cjs|py|go|rs|rb|java|kt)$/.test(path);
}

function importTargets(source: string): string[] {
  const targets: string[] = [];
  const patterns = [
    /from\s+['"](\.\.?\/[^'"]+)['"]/g,
    /require\(\s*['"](\.\.?\/[^'"]+)['"]\s*\)/g,
    /import\(\s*['"](\.\.?\/[^'"]+)['"]\s*\)/g,
  ];
  for (const re of patterns) {
    for (const m of source.matchAll(re)) targets.push(m[1]);
  }
  return targets;
}

function resolveImport(fromPath: string, spec: string): string[] {
  const parts = [...fromPath.split("/").slice(0, -1), ...spec.split("/")];
  const resolved: string[] = [];
  for (const p of parts) {
    if (p === "." || p === "") continue;
    if (p === "..") resolved.pop();
    else resolved.push(p);
  }
  const base = resolved.join("/");
  return [
    base,
    `${base}.js`,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mjs`,
    `${base}/index.js`,
    `${base}/index.ts`,
  ];
}

function stubExcerpt(content: string): { stub: boolean; reason: string; excerpt: string } {
  const lines = content.split("\n");
  const code = lines.filter((l) => {
    const t = l.trim();
    return t && !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*") && !t.startsWith("#");
  });
  const joined = code.join("\n");
  if (/NotImplementedError|throw new Error\(['"]TODO|raise NotImplementedError/.test(content)) {
    return {
      stub: true,
      reason: "NotImplemented / TODO error",
      excerpt: lines.find((l) => /NotImplemented|TODO/.test(l))?.trim() ?? lines.slice(0, 3).join("\n"),
    };
  }
  if (code.length <= 3 && /\bpass\b/.test(joined)) {
    return { stub: true, reason: "empty pass stub", excerpt: joined.slice(0, 200) };
  }
  if (code.length <= 4 && /export (async )?function \w+\([^)]*\)\s*\{\s*\}/.test(joined.replace(/\s+/g, " "))) {
    return { stub: true, reason: "empty function stub", excerpt: joined.slice(0, 200) };
  }
  const commentBlock = consecutiveCommentLines(lines);
  if (commentBlock >= 10 && code.length < commentBlock) {
    return { stub: true, reason: "mostly commented-out block", excerpt: lines.slice(0, 6).join("\n") };
  }
  return { stub: false, reason: "", excerpt: "" };
}

function consecutiveCommentLines(lines: string[]): number {
  let max = 0;
  let cur = 0;
  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith("//") || t.startsWith("#") || t.startsWith("*")) {
      cur += 1;
      max = Math.max(max, cur);
    } else {
      cur = 0;
    }
  }
  return max;
}

export async function collectAbandoned(repoPath: string): Promise<AbandonedHit[]> {
  const files = (await gitLines(repoPath, ["ls-files"])).filter(
    (p) => isSource(p) && !SKIP.test(p),
  );
  const contents = new Map<string, string>();
  for (const path of files) {
    const body = await gitOk(repoPath, ["show", `HEAD:${path}`]);
    if (body !== null) contents.set(path, body);
  }

  const imported = new Set<string>();
  for (const [path, body] of contents) {
    for (const spec of importTargets(body)) {
      for (const candidate of resolveImport(path, spec)) imported.add(candidate);
    }
  }

  const hits: AbandonedHit[] = [];
  for (const [path, body] of contents) {
    const stub = stubExcerpt(body);
    if (stub.stub) {
      hits.push({
        id: `abandoned:${path}:stub`,
        path,
        reason: stub.reason,
        excerpt: stub.excerpt,
      });
    }
    const neverImported =
      !imported.has(path) &&
      !/^(src\/)?index\.(js|ts|mjs|cjs)$/.test(path) &&
      !/\.test\.(js|ts)$/.test(path) &&
      !/\.spec\.(js|ts)$/.test(path);
    if (neverImported && files.length > 1) {
      const referenced = [...contents.entries()].some(
        ([, other]) => other.includes(path) || other.includes(path.replace(/^src\//, "")),
      );
      if (!referenced && !path.endsWith("index.js") && !path.endsWith("app.js")) {
        hits.push({
          id: `abandoned:${path}:orphan`,
          path,
          reason: "file never imported",
          excerpt: body.split("\n").slice(0, 4).join("\n"),
        });
      }
    }
  }

  const unique = new Map<string, AbandonedHit>();
  for (const hit of hits) unique.set(hit.id, hit);
  return [...unique.values()];
}

export async function listTree(repoPath: string, subpath = ""): Promise<string[]> {
  const args = subpath ? ["ls-tree", "-r", "--name-only", "HEAD", "--", subpath] : ["ls-tree", "-r", "--name-only", "HEAD"];
  return gitLines(repoPath, args);
}

export async function showRev(repoPath: string, rev: string): Promise<string> {
  return gitText(repoPath, ["show", "--stat", rev]);
}
