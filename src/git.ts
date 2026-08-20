export async function git(
  cwd: string,
  args: string[],
  options: { allowFail?: boolean } = {},
): Promise<{ stdout: string; stderr: string; code: number }> {
  const proc = Bun.spawn(["git", ...args], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code !== 0 && !options.allowFail) {
    throw new Error(`git ${args.join(" ")} failed (exit ${code}): ${stderr.trim() || stdout.trim()}`);
  }
  return { stdout, stderr, code };
}

export async function gitText(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await git(cwd, args);
  return stdout;
}

export async function gitLines(cwd: string, args: string[]): Promise<string[]> {
  const stdout = await gitText(cwd, args);
  return stdout.split("\n").filter((line) => line.length > 0);
}

export async function gitOk(cwd: string, args: string[]): Promise<string | null> {
  const { stdout, code } = await git(cwd, args, { allowFail: true });
  return code === 0 ? stdout : null;
}
