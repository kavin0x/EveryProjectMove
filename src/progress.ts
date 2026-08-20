export type Writer = {
  write(chunk: string): void;
  isTTY?: boolean;
};

export type Progress = {
  begin(total: number): void;
  tick(label: string): void;
  info(message: string): void;
  warn(message: string): void;
  finish(label?: string): void;
};

const BAR_WIDTH = 24;

function padElapsed(ms: number): string {
  return `${(ms / 1000).toFixed(1).padStart(5)}s`;
}

function renderBar(current: number, total: number, ascii: boolean): string {
  const safeTotal = Math.max(total, 1);
  const ratio = Math.min(1, Math.max(0, current / safeTotal));
  const filled = Math.round(ratio * BAR_WIDTH);
  const on = ascii ? "#" : "█";
  const off = ascii ? "-" : "░";
  const pct = String(Math.round(ratio * 100)).padStart(3);
  return `[${on.repeat(filled)}${off.repeat(BAR_WIDTH - filled)}] ${pct}%`;
}

export function silentProgress(): Progress {
  return {
    begin() {},
    tick() {},
    info() {},
    warn() {},
    finish() {},
  };
}

export function createProgress(options: {
  stream?: Writer;
  isTTY?: boolean;
  ascii?: boolean;
  now?: () => number;
} = {}): Progress {
  const stream = options.stream ?? process.stderr;
  const isTTY = options.isTTY ?? Boolean(stream.isTTY);
  const ascii = options.ascii ?? Boolean(process.env.NO_COLOR);
  const now = options.now ?? (() => Date.now());
  const started = now();
  let total = 0;
  let current = 0;
  let label = "";
  let barOpen = false;

  const elapsed = () => padElapsed(now() - started);

  const clearBar = () => {
    if (barOpen && isTTY) stream.write("\r\x1b[2K");
  };

  const drawBar = () => {
    if (!isTTY || total <= 0) return;
    stream.write(`\r${renderBar(current, total, ascii)}  ${label}`);
    barOpen = true;
  };

  const line = (kind: "info" | "warn", message: string) => {
    clearBar();
    const prefix = kind === "warn" ? "warn" : "log";
    stream.write(`[${elapsed()}] ${prefix}  ${message}\n`);
    if (isTTY) drawBar();
  };

  return {
    begin(nextTotal) {
      total = nextTotal;
      current = 0;
      label = "";
      if (!isTTY) stream.write(`[${elapsed()}] log  starting ${total} steps\n`);
      else drawBar();
    },
    tick(nextLabel) {
      current = Math.min(current + 1, Math.max(total, current + 1));
      label = nextLabel;
      if (isTTY) drawBar();
      else stream.write(`[${elapsed()}] step ${current}/${total}  ${nextLabel}\n`);
    },
    info(message) {
      line("info", message);
    },
    warn(message) {
      line("warn", message);
    },
    finish(doneLabel) {
      if (doneLabel) label = doneLabel;
      current = Math.max(current, total);
      if (isTTY) {
        drawBar();
        stream.write("\n");
        barOpen = false;
      } else {
        stream.write(`[${elapsed()}] log  done${doneLabel ? `  ${doneLabel}` : ""}\n`);
      }
    },
  };
}

export { renderBar };
