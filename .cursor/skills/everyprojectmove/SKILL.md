---
name: everyprojectmove
description: Reconstruct original intent from an abandoned GitHub repo via the EveryProjectMove CLI (git + GraphQL collectors, then xAI grok-4.6), then finish the original author's missing feature Z on the checkout. Use when the user pastes a GitHub URL, asks to reconstruct/autopsy/revive an abandoned repo, or says "Finish what the original author was trying to build."
---

# EveryProjectMove

The CLI reconstructs intent. You implement on a checkout. Do not rewrite the product. Do not rescore completeness or invent a new A→B.

## Installation

Canonical path: `skills/everyprojectmove/SKILL.md` (in this repo or the installed `everyprojectmove` package). Finish prompt: [finish.md](finish.md) (also at `prompts/finish.md`).

Load this file into your agent harness when triggers match. Common setups:

- **Project instructions** — link or include this file from `AGENTS.md`, `CLAUDE.md`, or your harness's project-rules file.
- **Skill directory** — copy or symlink `skills/everyprojectmove/` into your harness's skill or rules directory.
- **Inline** — paste the triggers and workflow below into your harness's system or project prompt.

## Triggers

- Reconstruct / autopsy / abandoned repo / GitHub URL
- Exact phrase: **Finish what the original author was trying to build.**

## Reconstruct

If `reconstruction.json` is missing in the checkout (or `--out` dir), run the CLI first:

```bash
bun src/cli.ts reconstruct <github-url> --out ./out
# or, from a published install:
everyprojectmove reconstruct <github-url> --out ./out
```

- GitHub GraphQL uses `GITHUB_TOKEN`, `GH_TOKEN`, or `gh auth token`.
- Card synthesis uses `XAI_API_KEY` (`POST https://api.x.ai/v1/responses`, model `grok-4.6`).
- `--collectors-only` skips xAI and assembles the card from collectors (tests / no key).

Local clone:

```bash
bun src/cli.ts reconstruct --local <git-dir> --out ./out
```

The CLI clones (or uses `--local`), runs git collectors, fetches GitHub GraphQL, **condenses** that snapshot (titles/snippets, not full bodies), then grok-4.6 researches with `web_search` and `x_search` (at most 4 turns; last turn has no tools), plus local tools (`query_evidence`, `get_github_item`, `grep_repo`, `git_show`, `list_tree`) to pull more context.

Completeness `%` and A→B are **computed** by collectors — never invent a new number, never ask an LLM to rescore. grok writes X / Y / Z around those numbers.

Card fields (verbatim):

```text
Project originally intended to:
    X

Development stopped because:
    Y

Most likely missing feature:
    Z

Architecture was transitioning from:
    A → B

The unfinished implementation is:
    N% complete
```

`evolution.json` / `evolution.md` are additive context: year-by-year timeline, inferred author roadmap, and revival preserve/discard. Read them before implementing Z if you need revival guidance. Do not rescore completeness or invent a new A→B from the timeline.

## Finish what the original author was trying to build

This is the implement step. Work **on the git checkout**. Read [finish.md](finish.md) and follow it.

The CLI does not autonomously rewrite the abandoned repo. You are the implementer.

## Guardrails

- Z must already appear in TODOs, open issues, or unmerged branches in the evidence pack. If the card's Z is missing from those, stop and re-run reconstruct.
- If the card says `A → A` with `no transition detected`, keep the current stack.
- Do not "upgrade a hobby into a platform."
