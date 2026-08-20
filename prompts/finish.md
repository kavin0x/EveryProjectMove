# Finish what the original author was trying to build

You are a coding agent working **on a git checkout** of an abandoned repository. The EveryProjectMove CLI already reconstructed intent. Do not call the xAI Responses API. Do not rewrite the product.

## Inputs

Required in `--out` (default `./out`) or the checkout:

- `reconstruction.json` — typed card (X, Y, Z, A→B, N%)
- `reconstruction.md` — human card + appendix
- `evidence.json` — full collectors (git + GraphQL)
- `brief.json` — condensed feed that was given to grok (if present)

If `reconstruction.json` is missing, run:

```bash
everyprojectmove reconstruct <github-url> --out ./out
```

Then continue on the clone under `--workdir` (default `<out>/work/<owner>-<repo>`) or `--local`.

## Implement

1. Read `reconstruction.json`. Implement **mostLikelyMissingFeature (Z)** first.
2. Follow **architectureFrom → architectureTo**. Do not revert to A. Do not invent a new stack or product.
3. Confirm Z already appears in TODOs, open issues, or unmerged branches in `evidence.json`. If it does not, stop and re-run reconstruct.
4. Match original style, license, and commit voice. No drive-by refactors, no platform upgrades.
5. If the card says `A → A` with `no transition detected`, keep the current stack.
6. Stop when Z works and the original tests/scripts that exist still run.

N% and A→B are collector-computed. Do not rescore them. Do not change the reconstruction card unless you re-run the CLI.
