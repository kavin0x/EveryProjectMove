import { CliError } from "./errors.ts";

export function requireXaiKey(): string {
  const key = process.env.XAI_API_KEY?.trim();
  if (!key) {
    throw new CliError(
      "XAI_API_KEY is required for reconstruct.\nCopy .env.example to .env and set XAI_API_KEY, or pass --collectors-only for a deterministic preview without xAI.",
    );
  }
  return key;
}

export async function resolveGithubToken(): Promise<string | null> {
  const envToken = process.env.GITHUB_TOKEN?.trim() || process.env.GH_TOKEN?.trim();
  if (envToken) return envToken;
  try {
    const proc = Bun.spawn(["gh", "auth", "token"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, code] = await Promise.all([
      new Response(proc.stdout).text(),
      proc.exited,
    ]);
    if (code === 0) {
      const token = stdout.trim();
      return token || null;
    }
  } catch {
    // gh is optional
  }
  return null;
}
