import fs from 'node:fs';
import path from 'node:path';

let logFile: string | null = null;

export function initLogger(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
  logFile = path.join(dir, 'thronebound.log');
  try {
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1_000_000) fs.renameSync(logFile, logFile + '.old');
  } catch {
    /* logging must never break the app */
  }
}

export function log(level: 'info' | 'warn' | 'error', message: string, extra?: unknown): void {
  const line = `${new Date().toISOString()} [${level}] ${message}${extra instanceof Error ? ` ${extra.stack ?? extra.message}` : extra !== undefined ? ` ${JSON.stringify(extra)}` : ''}\n`;
  if (process.env.THRONEBOUND_VERBOSE) process.stderr.write(line);
  if (logFile) {
    try {
      fs.appendFileSync(logFile, line);
    } catch {
      /* ignore */
    }
  }
}
