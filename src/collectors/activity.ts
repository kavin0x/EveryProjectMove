import type { ActivityReport, AuthorActivity, CommitRecord, MaintainerDropOff } from "../types.ts";

const YEAR_MS = 365 * 86_400_000;

function authorKey(name: string, email: string): string {
  return `${name.toLowerCase().trim()}|${email.toLowerCase().trim()}`;
}

function yearOf(iso: string): number | null {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Date(t).getUTCFullYear();
}

export function collectActivity(commits: CommitRecord[]): ActivityReport {
  const map = new Map<
    string,
    { name: string; email: string; times: string[]; byYear: Map<number, number> }
  >();
  for (const c of commits) {
    const key = authorKey(c.authorName, c.authorEmail);
    const existing = map.get(key);
    const year = yearOf(c.authoredAt);
    if (existing) {
      existing.times.push(c.authoredAt);
      if (year !== null) existing.byYear.set(year, (existing.byYear.get(year) ?? 0) + 1);
    } else {
      const byYear = new Map<number, number>();
      if (year !== null) byYear.set(year, 1);
      map.set(key, {
        name: c.authorName,
        email: c.authorEmail,
        times: [c.authoredAt],
        byYear,
      });
    }
  }

  const authors: AuthorActivity[] = [...map.values()].map((a) => {
    const parsed = a.times.map((t) => Date.parse(t)).filter((t) => !Number.isNaN(t));
    parsed.sort((x, y) => x - y);
    return {
      name: a.name,
      email: a.email,
      commitCount: a.times.length,
      firstCommitAt: new Date(parsed[0] ?? 0).toISOString(),
      lastCommitAt: new Date(parsed[parsed.length - 1] ?? 0).toISOString(),
      byYear: [...a.byYear.entries()]
        .sort((x, y) => x[0] - y[0])
        .map(([year, count]) => ({ year, count })),
    };
  });
  authors.sort((a, b) => b.commitCount - a.commitCount);

  const total = commits.length || 1;
  const stallMs = authors.reduce((max, a) => {
    const t = Date.parse(a.lastCommitAt);
    return Number.isNaN(t) ? max : Math.max(max, t);
  }, 0);

  const dropOffs: MaintainerDropOff[] = [];
  if (stallMs > 0) {
    for (const a of authors) {
      const share = a.commitCount / total;
      if (share <= 0.2) continue;
      const last = Date.parse(a.lastCommitAt);
      if (Number.isNaN(last)) continue;
      const gap = stallMs - last;
      if (gap > YEAR_MS) {
        dropOffs.push({
          name: a.name,
          email: a.email,
          lastCommitAt: a.lastCommitAt,
          silentDaysBeforeStall: Math.floor(gap / 86_400_000),
          share,
        });
      }
    }
  }

  return { authors, dropOffs };
}
