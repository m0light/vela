import { app } from 'electron';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** Local-only log. Nothing is uploaded; the file never contains credentials. */
let logPath: string | null = null;

function file(): string {
  if (logPath) return logPath;
  try {
    const directory = app.getPath('logs');
    mkdirSync(directory, { recursive: true });
    logPath = join(directory, 'vela.log');
  } catch {
    logPath = '';
  }
  return logPath;
}

type Level = 'debug' | 'info' | 'warn' | 'error';

function write(level: Level, message: string, details: unknown[]): void {
  const line = `[${new Date().toISOString()}] ${level.toUpperCase()} ${message}${
    details.length ? ` ${details.map(format).join(' ')}` : ''
  }`;
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);

  const path = file();
  if (!path) return;
  try {
    appendFileSync(path, `${line}\n`, 'utf8');
  } catch {
    // Logging must never take the app down.
  }
}

function format(value: unknown): string {
  if (value instanceof Error) return value.message;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export const log = {
  debug: (message: string, ...details: unknown[]): void => write('debug', message, details),
  info: (message: string, ...details: unknown[]): void => write('info', message, details),
  warn: (message: string, ...details: unknown[]): void => write('warn', message, details),
  error: (message: string, ...details: unknown[]): void => write('error', message, details),
};
