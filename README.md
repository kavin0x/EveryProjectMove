# EveryProjectMove

**What was this abandoned repo supposed to become — and how close did they get?**

Give it an abandoned GitHub repository. Collectors gather git history plus GitHub GraphQL. Completeness is a **computed** percentage, not a model guess. grok-4.6 writes the narrative card (X / Y / Z) around that number, then a coding agent can:

**Finish what the original author was trying to build.**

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
    73% complete
```

It also reconstructs the **evolutionary story** — year-by-year phases, an inferred author roadmap (TODOs × issues × rejected PRs × branches × deleted code), and a revival Q&A:

```text
Repository: owner/repo

2018
 └─ Original architecture
      ↓
2023
 └─ Major rewrite
      ↓
2024
 └─ Development stops
```

Then: *If I wanted to revive this project today, what should I preserve, what should I throw away, and why?*

No web app in v1. The CLI reconstructs. The skill + [prompts/finish.md](prompts/finish.md) implement on a checkout.

## Install

Requires [bun](https://bun.sh) ≥ 1.1.

```bash
cd EveryProjectMove
bun install
cp .env.example .env   # XAI_API_KEY required; GITHUB_TOKEN optional (or GH_TOKEN / gh auth token)
```

```bash
bun src/cli.ts reconstruct https://github.com/owner/repo --out ./out
bun src/cli.ts card --dir ./out
```

### Auth

| Variable                     | Role                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------- |
| `XAI_API_KEY`                | `POST https://api.x.ai/v1/responses` with model `grok-4.6`. Required unless `--collectors-only` |
| `GITHUB_TOKEN` or `GH_TOKEN` | GraphQL issues/PRs/discussions/releases/identities. Falls back to `gh auth token`               |

Collector-only reconstruct on the bundled fixture (no xAI):

```bash
bun scripts/build-fixture.ts
bun src/cli.ts reconstruct --local fixtures/abandoned-toy --out ./out --collectors-only
```

Writes `brief.json`, `evidence.json`, `reconstruction.json`, `reconstruction.md`, `evolution.json`, `evolution.md`. The xAI path also writes `research.md` and `external-refs.json`.

## How it works

1. **Clone** the repo. Commit history, branches, README versions, TODOs, abandoned stubs, dependencies, tags, and identities come from `git`.
2. **GitHub GraphQL** (`POST https://api.github.com/graphql`) pulls issues, PRs, discussions, releases, and mentionable users in one nested query with pagination caps (200 / 100 / 50).
3. **Condense.** GraphQL bodies, comments, and extra fields are stripped. The model gets titles, labels, snippets, and computed scores in `brief.json`.
4. **Score** claimed features ∪ stubs ∪ unmerged branches:
  `N = round(100 * present / max(claimed + stubs_unmatched + unmerged, 1))`
   Clamped 5–95 unless the tree is empty (0) or every claimed item has tests and no stubs (100). A→B is the dependency-family shift (for example Express → Hono).
5. **Evolution.** Collectors build a dated timeline (origin, rewrites, dep shifts, maintainer drop-off, stall) and correlate a roadmap. grok-4.6 may append external events (forks, CVEs, community fixes) and writes the revival guide. Timeline dates/statuses stay collector-locked.
6. **xAI** (`POST https://api.x.ai/v1/responses`, streamed): research with `web_search` and `x_search` (at most 4 turns; the last omits tools), plus local tools. Card pass uses `text.format` json_schema (not Chat Completions `response_format`). Completeness `%` and A→B are locked to collector values. Skip image generation and code interpreter.
7. **Agent skill** (`[skills/everyprojectmove/SKILL.md](skills/everyprojectmove/SKILL.md)`) + [prompts/finish.md](prompts/finish.md): implement Z along A→B on the checkout. The CLI does not rewrite the abandoned repo.

### Agent skill setup

The canonical skill lives at `skills/everyprojectmove/SKILL.md`. Harnesses that read `AGENTS.md` pick it up automatically. Otherwise, copy or symlink that folder into your harness's skill or project-instructions location.

## Tests

```bash
bun test
```

Collectors and scoring run against `fixtures/abandoned-toy` (generated git history). GraphQL and xAI use recorded JSON — no live API calls.

## License

Apache 2.0
