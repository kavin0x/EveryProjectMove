import type { CommitRecord, Identity } from "../types.ts";

function collapseKey(name: string, email: string): string {
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  const n = name.toLowerCase().replace(/\s+/g, " ").trim();
  return `${n}|${local}`;
}

export function collectIdentities(
  commits: CommitRecord[],
  mentionable: { login: string; name: string | null }[] = [],
): Identity[] {
  const map = new Map<string, Identity>();
  for (const c of commits) {
    const key = collapseKey(c.authorName, c.authorEmail);
    const existing = map.get(key);
    if (existing) {
      if (!existing.emails.includes(c.authorEmail)) existing.emails.push(c.authorEmail);
      existing.commitCount += 1;
    } else {
      map.set(key, {
        name: c.authorName,
        emails: [c.authorEmail],
        logins: [],
        commitCount: 1,
      });
    }
  }
  for (const user of mentionable) {
    const byName = [...map.values()].find(
      (id) => user.name && id.name.toLowerCase() === user.name.toLowerCase(),
    );
    if (byName && !byName.logins.includes(user.login)) byName.logins.push(user.login);
  }
  return [...map.values()].sort((a, b) => b.commitCount - a.commitCount);
}
