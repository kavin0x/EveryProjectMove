#!/usr/bin/env bun
import { CliError, isCliError } from "./errors.ts";
import { createProgress, silentProgress } from "./progress.ts";
import { reprintCard, reconstruct } from "./reconstruct.ts";

const VERSION = "1.0.0";

const HELP = `everyprojectmove — reconstruct original intent from an abandoned GitHub repo

Usage:
  everyprojectmove reconstruct <github-url> [--out <dir>] [--workdir <dir>]
  everyprojectmove reconstruct --local <git-dir> [--out <dir>] [--collectors-only]
  everyprojectmove card [--dir <out>]
  everyprojectmove --help
  everyprojectmove --version

Auth:
  XAI_API_KEY          grok-4.6 Responses API (required unless --collectors-only)
  GITHUB_TOKEN         or GH_TOKEN, else \`gh auth token\`
                       GraphQL issues / PRs / discussions / releases / identities

Flags:
  --out <dir>          output directory (default: ./out)
  --workdir <dir>      clone directory (default: <out>/work)
  --local <git-dir>    use an existing clone instead of cloning
  --collectors-only    skip xAI; assemble the card from collectors
  --dir <out>          (card) directory with reconstruction.json
  --quiet              no progress bar or stage logs (stderr)

Progress and logs go to stderr. The reconstruction card prints to stdout.

Writes to --out (default ./out):
  brief.json           condensed GitHub + git feed given to grok
  evidence.json        full collector output + computed completeness
  reconstruction.json  typed card
  reconstruction.md    human card + evidence appendix
  evolution.json       timeline, inferred roadmap, revival guide
  evolution.md         year tree + roadmap + revival Q&A
  external-refs.json   blogs / HN / X / README URLs when found
  research.md          grok research notes (xAI path)
`;

type FlagMap = Record<string, string | boolean>;

function parseFlags(argv: string[]): { positional: string[]; flags: FlagMap } {
  const positional: string[] = [];
  const flags: FlagMap = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") flags.help = true;
    else if (arg === "--version" || arg === "-v") flags.version = true;
    else if (arg === "--collectors-only") flags.collectorsOnly = true;
    else if (arg === "--quiet" || arg === "-q") flags.quiet = true;
    else if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("-")) flags[key] = true;
      else {
        flags[key] = next;
        i += 1;
      }
    } else positional.push(arg);
  }
  return { positional, flags };
}

async function main(argv: string[]): Promise<void> {
  const { positional, flags } = parseFlags(argv);
  if (flags.help || positional.length === 0) {
    console.log(HELP);
    if (positional.length === 0 && !flags.help) throw new CliError("Missing command. See --help.", 2);
    return;
  }
  if (flags.version) {
    console.log(VERSION);
    return;
  }

  const cmd = positional[0];
  if (cmd === "reconstruct") {
    const url = positional[1];
    const local = typeof flags.local === "string" ? flags.local : undefined;
    if (!url && !local) {
      throw new CliError("reconstruct requires a GitHub URL or --local <path>.\nExample: everyprojectmove reconstruct https://github.com/acme/abandoned-toy");
    }
    const outDir = typeof flags.out === "string" ? flags.out : "out";
    const workdir = typeof flags.workdir === "string" ? flags.workdir : `${outDir}/work`;
    const { printed, pack } = await reconstruct({
      githubUrl: url,
      localPath: local,
      outDir,
      workdir,
      collectorsOnly: Boolean(flags.collectorsOnly),
      progress: flags.quiet ? silentProgress() : createProgress(),
    });
    console.log(printed);
    console.log("");
    console.log(`Wrote ${outDir}/brief.json, evidence.json, reconstruction.json, reconstruction.md, evolution.json, evolution.md`);
    console.log("Appendix (formula, citations, collector stats) is in reconstruction.md");
    if (pack.githubWarning) console.error(`Note: ${pack.githubWarning}`);
    return;
  }

  if (cmd === "card") {
    const dir = typeof flags.dir === "string" ? flags.dir : "out";
    console.log(await reprintCard(dir));
    return;
  }

  throw new CliError(`Unknown command: ${cmd}\n${HELP}`, 2);
}

if (import.meta.main) {
  main(process.argv.slice(2)).catch((error) => {
    if (isCliError(error)) {
      console.error(error.message);
      process.exit(error.exitCode);
    }
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}

export { main, parseFlags, HELP, VERSION };
