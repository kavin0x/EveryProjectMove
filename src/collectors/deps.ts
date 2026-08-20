import { gitOk } from "../git.ts";
import type { CommitRecord, DepManifest, DepSample, DependencyShift } from "../types.ts";
import { firstCommitHash, headHash } from "./branches.ts";

const MANIFESTS: { path: string; kind: string }[] = [
  { path: "package.json", kind: "npm" },
  { path: "bun.lock", kind: "bun" },
  { path: "go.mod", kind: "go" },
  { path: "Cargo.toml", kind: "cargo" },
  { path: "pyproject.toml", kind: "python" },
  { path: "requirements.txt", kind: "python" },
  { path: "Gemfile", kind: "ruby" },
  { path: "composer.json", kind: "php" },
];

function namesFromManifest(path: string, raw: string): string[] {
  if (path.endsWith("package.json") || path.endsWith("composer.json")) {
    try {
      const json = JSON.parse(raw) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        require?: Record<string, string>;
      };
      return [
        ...Object.keys(json.dependencies ?? {}),
        ...Object.keys(json.devDependencies ?? {}),
        ...Object.keys(json.require ?? {}).filter((k) => k !== "php"),
      ];
    } catch {
      return [];
    }
  }
  if (path.endsWith("go.mod")) {
    return raw
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("require ") || /^\S+\s+v\d/.test(l))
      .map((l) => l.replace(/^require\s+/, "").split(/\s+/)[0])
      .filter(Boolean);
  }
  if (path.endsWith("Cargo.toml")) {
    const names: string[] = [];
    let inDeps = false;
    for (const line of raw.split("\n")) {
      if (/^\[.+\]/.test(line)) inDeps = /dependencies/i.test(line);
      else if (inDeps) {
        const m = line.match(/^([A-Za-z0-9_-]+)\s*=/);
        if (m) names.push(m[1]);
      }
    }
    return names;
  }
  if (path.endsWith("requirements.txt")) {
    return raw
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"))
      .map((l) => l.split(/[<>=!~\[]/)[0].trim())
      .filter(Boolean);
  }
  if (path.endsWith("pyproject.toml")) {
    const names: string[] = [];
    for (const line of raw.split("\n")) {
      const m = line.match(/["']([A-Za-z0-9_-]+)(?:[<>=!~]|["'])/);
      if (m) names.push(m[1]);
    }
    return names;
  }
  if (path === "Gemfile") {
    return [...raw.matchAll(/gem\s+["']([^"']+)["']/g)].map((m) => m[1]);
  }
  return [];
}

async function loadManifests(repoPath: string, rev: string): Promise<DepManifest[]> {
  const out: DepManifest[] = [];
  for (const { path, kind } of MANIFESTS) {
    const raw = await gitOk(repoPath, ["show", `${rev}:${path}`]);
    if (!raw) continue;
    out.push({
      path,
      kind,
      names: namesFromManifest(path, raw),
      raw,
    });
  }
  return out;
}

function namesOf(manifests: DepManifest[]): string[] {
  return [...new Set(manifests.flatMap((m) => m.names))].sort();
}

function delta(prev: string[], next: string[]): { added: string[]; removed: string[] } {
  const prevSet = new Set(prev);
  const nextSet = new Set(next);
  return {
    added: next.filter((n) => !prevSet.has(n)),
    removed: prev.filter((n) => !nextSet.has(n)),
  };
}

export async function collectDependencies(
  repoPath: string,
  rewriteCommits: CommitRecord[] = [],
): Promise<DependencyShift> {
  const first = await firstCommitHash(repoPath);
  const head = await headHash(repoPath);
  const firstManifests = first ? await loadManifests(repoPath, first) : [];
  const headManifests = await loadManifests(repoPath, "HEAD");
  const firstNames = namesOf(firstManifests);
  const headNames = namesOf(headManifests);
  const { added, removed } = delta(firstNames, headNames);

  const points: { hash: string; authoredAt: string }[] = [];
  const seen = new Set<string>();
  const pushPoint = (hash: string | null, authoredAt: string) => {
    if (!hash || seen.has(hash)) return;
    seen.add(hash);
    points.push({ hash, authoredAt });
  };
  if (first) {
    const firstDate =
      rewriteCommits.find((c) => c.hash === first)?.authoredAt ??
      (await gitOk(repoPath, ["log", "-1", "--format=%aI", first]))?.trim() ??
      "";
    pushPoint(first, firstDate);
  }
  const rewrites = [...rewriteCommits].sort(
    (a, b) => Date.parse(a.authoredAt) - Date.parse(b.authoredAt),
  );
  for (const c of rewrites) pushPoint(c.hash, c.authoredAt);
  pushPoint(head, (await gitOk(repoPath, ["log", "-1", "--format=%aI", "HEAD"]))?.trim() ?? "");

  const samples: DepSample[] = [];
  let prevNames: string[] = [];
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    const manifests = await loadManifests(repoPath, point.hash);
    const names = namesOf(manifests);
    const d = i === 0 ? { added: [], removed: [] } : delta(prevNames, names);
    samples.push({
      hash: point.hash,
      authoredAt: point.authoredAt,
      names,
      added: d.added,
      removed: d.removed,
    });
    prevNames = names;
  }

  return { first: firstManifests, head: headManifests, added, removed, samples };
}
