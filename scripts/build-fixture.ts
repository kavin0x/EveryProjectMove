#!/usr/bin/env bun
/**
 * Builds fixtures/abandoned-toy as a real git repo with README drift,
 * Express → Hono, TODOs, NotImplementedError, and an unmerged feat/oauth branch.
 */
import { mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

export const FIXTURE_AUTHOR = {
  name: "Ada Example",
  email: "ada@example.com",
};

export const FIXTURE_AUTHOR_BOB = {
  name: "Bob Example",
  email: "bob@example.com",
};

type Author = { name: string; email: string };

const FILES_V1_README = `# Express REST API for personal todos

A small Express server for CRUD on personal todo items.
`;

const FILES_V2_README = `# ToyTodo

Hono-based Todo API with planned OAuth.

Started as an Express REST service; migrating the HTTP layer to Hono.

## Features
- Todo CRUD
- Users

## Roadmap
- OAuth login
- GraphQL API
- Team workspaces
`;

function packageJson(deps: Record<string, string>): string {
  return `${JSON.stringify(
    {
      name: "toytodo",
      version: "0.1.0",
      private: true,
      type: "module",
      dependencies: deps,
    },
    null,
    2,
  )}\n`;
}

const TODOS_JS = `const todos = [];

export function listTodos() {
  return [...todos];
}

export function addTodo(title) {
  const item = { id: todos.length + 1, title, done: false };
  todos.push(item);
  return item;
}

export function completeTodo(id) {
  const item = todos.find((t) => t.id === id);
  if (item) item.done = true;
  return item ?? null;
}
`;

const TODOS_TEST = `import { addTodo, listTodos } from "./todos.js";

export function testListTodos() {
  addTodo("ship oauth");
  if (listTodos().length < 1) throw new Error("expected todos");
}
`;

const USERS_JS = `const users = [{ id: 1, name: "Ada" }];

export function listUsers() {
  return [...users];
}

export function getUser(id) {
  return users.find((u) => u.id === id) ?? null;
}
`;

const INDEX_EXPRESS = `import express from "express";
import { listTodos, addTodo } from "./todos.js";

const app = express();
app.get("/todos", (_req, res) => res.json(listTodos()));
app.post("/todos", express.json(), (req, res) => res.json(addTodo(req.body.title)));
app.listen(3000);
`;

const APP_HONO = `import { Hono } from "hono";
import { listTodos, addTodo } from "./todos.js";
import { listUsers } from "./users.js";

export const app = new Hono();
app.get("/todos", (c) => c.json(listTodos()));
app.post("/todos", async (c) => {
  const body = await c.req.json();
  return c.json(addTodo(body.title));
});
app.get("/users", (c) => c.json(listUsers()));
`;

const INDEX_HONO = `import { app } from "./app.js";

export default {
  port: 3000,
  fetch: app.fetch,
};
`;

const AUTH_JS = `// TODO: implement OAuth login (authorization code + token exchange)

export async function oauthLogin(_code) {
  throw new Error("TODO: OAuth");
}
`;

const GRAPHQL_JS = `export class NotImplementedError extends Error {
  constructor(feature) {
    super(\`NotImplemented: \${feature}\`);
    this.name = "NotImplementedError";
  }
}

export function createGraphqlSchema() {
  throw new NotImplementedError("GraphQL API");
}
`;

const TEAMS_JS = `export function listTeamWorkspaces() {
  throw new Error("TODO: team workspaces");
}
`;

const OAUTH_BRANCH = `// WIP OAuth module on feat/oauth — not merged

export function oauthAuthorizeUrl() {
  // TODO: wire OAuth provider
  return "/oauth/authorize";
}
`;

const LEGACY_EXPRESS = `import express from "express";

export function createExpressApp() {
  return express();
}
`;

type CommitSpec = {
  date: string;
  message: string;
  files: Record<string, string>;
  delete?: string[];
  author?: Author;
};

async function git(cwd: string, args: string[], env: Record<string, string>, author: Author = FIXTURE_AUTHOR) {
  const proc = Bun.spawn(["git", "-c", `user.name=${author.name}`, "-c", `user.email=${author.email}`, ...args], {
    cwd,
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code !== 0) throw new Error(`git ${args.join(" ")}: ${stderr || stdout}`);
  return stdout;
}

async function commit(cwd: string, spec: CommitSpec) {
  const author = spec.author ?? FIXTURE_AUTHOR;
  for (const [rel, body] of Object.entries(spec.files)) {
    const path = join(cwd, rel);
    await mkdir(dirname(path), { recursive: true });
    await Bun.write(path, body);
  }
  for (const rel of spec.delete ?? []) {
    await rm(join(cwd, rel), { force: true });
  }
  const env = {
    GIT_AUTHOR_NAME: author.name,
    GIT_AUTHOR_EMAIL: author.email,
    GIT_COMMITTER_NAME: author.name,
    GIT_COMMITTER_EMAIL: author.email,
    GIT_AUTHOR_DATE: spec.date,
    GIT_COMMITTER_DATE: spec.date,
  };
  await git(cwd, ["add", "-A"], env, author);
  await git(cwd, ["commit", "-m", spec.message], env, author);
}

export async function buildFixture(dest: string): Promise<string> {
  await rm(dest, { recursive: true, force: true });
  await mkdir(dest, { recursive: true });
  await git(dest, ["init", "-b", "main"], {});

  await commit(dest, {
    date: "2021-03-02T12:00:00Z",
    message: "feat: express todo API",
    author: FIXTURE_AUTHOR_BOB,
    files: {
      "README.md": FILES_V1_README,
      "package.json": packageJson({ express: "^4.18.2" }),
      "src/index.js": INDEX_EXPRESS,
      "src/todos.js": TODOS_JS,
      "src/legacy-express.js": LEGACY_EXPRESS,
    },
  });

  await commit(dest, {
    date: "2021-06-16T12:00:00Z",
    message: "test: cover todo CRUD",
    author: FIXTURE_AUTHOR_BOB,
    files: {
      "src/todos.test.js": TODOS_TEST,
    },
  });

  await commit(dest, {
    date: "2021-09-02T12:00:00Z",
    message: "docs: note the express stack",
    author: FIXTURE_AUTHOR_BOB,
    files: {
      "README.md": `${FILES_V1_README}\nMaintained by Bob.\n`,
    },
  });

  await commit(dest, {
    date: "2022-02-02T12:00:00Z",
    message: "feat: list users",
    files: {
      "src/users.js": USERS_JS,
    },
  });

  await commit(dest, {
    date: "2023-03-04T12:00:00Z",
    message: "rewrite: migrate HTTP layer from Express to Hono",
    files: {
      "README.md": FILES_V2_README,
      "package.json": packageJson({ express: "^4.18.2", hono: "^4.0.0" }),
      "src/app.js": APP_HONO,
    },
  });

  await commit(dest, {
    date: "2023-03-18T12:00:00Z",
    message: "wip: auth module",
    files: {
      "src/auth.js": AUTH_JS,
    },
  });

  await commit(dest, {
    date: "2023-04-02T12:00:00Z",
    message: "wip: GraphQL stub",
    files: {
      "src/graphql.js": GRAPHQL_JS,
    },
  });

  await commit(dest, {
    date: "2023-04-16T12:00:00Z",
    message: "wip: team workspaces stub",
    files: {
      "src/teams.js": TEAMS_JS,
    },
  });

  await commit(dest, {
    date: "2023-05-02T12:00:00Z",
    message: "rewrite: drop Express, serve Hono from index",
    files: {
      "package.json": packageJson({ hono: "^4.0.0" }),
      "src/index.js": INDEX_HONO,
    },
    delete: ["src/legacy-express.js"],
  });

  await commit(dest, {
    date: "2024-01-15T12:00:00Z",
    message: "got a new job, pausing this for now",
    files: {
      "CHANGELOG.md": "## Unreleased\n\nPaused. Looking for a maintainer someday.\n",
    },
  });

  await git(dest, ["checkout", "-b", "feat/oauth"], {
    GIT_AUTHOR_NAME: FIXTURE_AUTHOR.name,
    GIT_AUTHOR_EMAIL: FIXTURE_AUTHOR.email,
    GIT_COMMITTER_NAME: FIXTURE_AUTHOR.name,
    GIT_COMMITTER_EMAIL: FIXTURE_AUTHOR.email,
  });

  await commit(dest, {
    date: "2024-01-16T12:00:00Z",
    message: "wip: oauth authorize url",
    files: {
      "src/oauth.js": OAUTH_BRANCH,
    },
  });

  await git(dest, ["checkout", "main"], {
    GIT_AUTHOR_NAME: FIXTURE_AUTHOR.name,
    GIT_AUTHOR_EMAIL: FIXTURE_AUTHOR.email,
    GIT_COMMITTER_NAME: FIXTURE_AUTHOR.name,
    GIT_COMMITTER_EMAIL: FIXTURE_AUTHOR.email,
  });

  return dest;
}

const dest = join(import.meta.dir, "../fixtures/abandoned-toy");
if (import.meta.main) {
  await buildFixture(dest);
  console.log(`Built fixture at ${dest}`);
}
