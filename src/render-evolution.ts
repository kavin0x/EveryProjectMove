import type { EvolutionStory } from "./types.ts";

export function renderEvolutionTree(story: EvolutionStory, repoName: string): string {
  const lines = [`Repository: ${repoName}`, ""];
  const byYear = new Map<number, EvolutionStory["timeline"]>();
  for (const e of story.timeline) {
    const list = byYear.get(e.year) ?? [];
    list.push(e);
    byYear.set(e.year, list);
  }
  const years = [...byYear.keys()].sort((a, b) => a - b);
  for (let yi = 0; yi < years.length; yi++) {
    const year = years[yi];
    lines.push(String(year));
    const events = byYear.get(year) ?? [];
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      const detail = e.summary && e.summary !== e.label ? `${e.label} (${e.summary})` : e.label;
      lines.push(` └─ ${detail}`);
      const more = i < events.length - 1 || yi < years.length - 1;
      if (more) lines.push("      ↓");
    }
  }
  if (years.length === 0) lines.push("(no timeline events)");
  return lines.join("\n");
}

export function renderRoadmap(story: EvolutionStory): string {
  const lines = ["## Intended roadmap", ""];
  if (story.roadmap.length === 0) {
    lines.push("(none reconstructed)");
    return lines.join("\n");
  }
  for (const item of story.roadmap) {
    lines.push(`- ${item.name} — ${item.status} (${item.sources.join(", ")})`);
  }
  return lines.join("\n");
}

export function renderRevival(story: EvolutionStory): string {
  const lines = [
    "## If I wanted to revive this project today, what should I preserve, what should I throw away, and why?",
    "",
    "### Preserve",
    "",
  ];
  if (story.revival.preserve.length === 0) lines.push("(none)");
  for (const p of story.revival.preserve) {
    lines.push(`- **${p.item}** — ${p.reason}`);
  }
  lines.push("", "### Throw away", "");
  if (story.revival.discard.length === 0) lines.push("(none)");
  for (const d of story.revival.discard) {
    lines.push(`- **${d.item}** — ${d.reason}`);
  }
  lines.push("", "### Why", "", story.revival.summary);
  return lines.join("\n");
}

export function renderEvolutionMarkdown(story: EvolutionStory, repoName: string): string {
  return [
    renderEvolutionTree(story, repoName),
    "",
    renderRoadmap(story),
    "",
    renderRevival(story),
    "",
  ].join("\n");
}

export function repoNameFromPack(owner: string | null, repo: string | null, fallback = "unknown"): string {
  if (owner && repo) return `${owner}/${repo}`;
  return repo ?? fallback;
}
