import { AsyncLocalStorage } from 'node:async_hooks';
import { performance } from 'node:perf_hooks';
import { test, type Fixtures, type TestInfo } from '@playwright/test';

/**
 * Structured logging that shows up in the Playwright HTML report.
 *
 * - `log.step(title, body)` becomes a real report step (nested, timed, marked failed on error).
 * - Every log line is collected per test and attached to the report as `execution-log`.
 * - Warnings, errors and fatals are also added as test annotations, shown at the top of the test.
 * - Values under sensitive keys (password, token, apiKey, ...) are redacted.
 *
 * Outside a running test (scripts, `BrowserManager`) the logger only writes to the console
 * and `step` simply runs its body.
 *
 * Set `LOG_LEVEL` (debug | info | warning | error | fatal, default info) to choose what is recorded.
 */

export type LogLevel = 'debug' | 'info' | 'warning' | 'error' | 'fatal';

const SEVERITY: Record<LogLevel, number> = { debug: 10, info: 20, warning: 30, error: 40, fatal: 50 };

const WRITERS: Record<LogLevel, (line: string) => void> = {
  debug: console.debug,
  info: console.info,
  warning: console.warn,
  error: console.error,
  fatal: console.error,
};

/** Levels that are also raised as annotations on the test in the report. */
const ANNOTATED: ReadonlySet<LogLevel> = new Set<LogLevel>(['warning', 'error', 'fatal']);

const SENSITIVE_KEY = /pass(word|wd)?|secret|token|api[-_]?key|authorization|cookie|session/i;
const REDACTED = '***';
const MAX_DEPTH = 5;
const MAX_VALUE_LENGTH = 2_000;

export interface LogRecord {
  time: Date;
  level: LogLevel;
  logger: string;
  message: string;
  /** Redacted, already serialised context. */
  data?: string;
  /** Nesting depth of `log.step` calls the line was written in. */
  depth: number;
}

export interface StepOptions {
  /** Context logged with the step start, redacted like any other data. */
  data?: unknown;
  /** Report the failure at the caller of the step instead of inside it (Playwright `box`). */
  box?: boolean;
}

/** Records of each running test; a worker runs one test at a time, so `test.info()` picks the right one. */
const recordsByTest = new WeakMap<TestInfo, LogRecord[]>();
const stepDepth = new AsyncLocalStorage<number>();

function currentTestInfo(): TestInfo | undefined {
  try {
    return test.info();
  } catch {
    return undefined; // not inside a running test
  }
}

function thresholdFromEnv(): LogLevel {
  const level = process.env.LOG_LEVEL?.trim().toLowerCase();
  if (level === 'warn') return 'warning';
  return level && level in SEVERITY ? (level as LogLevel) : 'info';
}

/** Copy of `value` with sensitive keys masked, Errors flattened and cycles/deep nesting cut. */
export function redact(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, ...(value.stack ? { stack: value.stack } : {}) };
  }
  if (value === null || typeof value !== 'object') {
    return typeof value === 'bigint' ? value.toString() : value;
  }
  if (seen.has(value)) return '[Circular]';
  if (depth >= MAX_DEPTH) return '[Object]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1, seen));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SENSITIVE_KEY.test(key) ? REDACTED : redact(item, depth + 1, seen),
    ]),
  );
}

function serialise(data: unknown): string | undefined {
  if (data === undefined) return undefined;
  const clean = redact(data);
  let text: string;
  try {
    text = typeof clean === 'string' ? clean : JSON.stringify(clean);
  } catch {
    text = String(clean);
  }
  return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}… (truncated)` : text;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? (error.message.split('\n')[0] ?? error.name) : String(error);
}

/** One readable line: `12:01:02.345 INFO  [login-page]   → log in {"username":"standard_user"}`. */
export function formatRecord(record: LogRecord): string {
  const time = record.time.toISOString().slice(11, 23);
  const level = record.level.toUpperCase().padEnd(7);
  const indent = '  '.repeat(record.depth);
  const data = record.data ? ` ${record.data}` : '';
  return `${time} ${level} [${record.logger}] ${indent}${record.message}${data}`;
}

export class Logger {
  private readonly threshold: LogLevel;

  /**
   * @param name shown on every line, usually the class or module (`login-page`, `page-engine`).
   * @param level minimum level recorded; defaults to `LOG_LEVEL` or info.
   */
  constructor(
    readonly name: string,
    level?: LogLevel,
  ) {
    this.threshold = level ?? thresholdFromEnv();
  }

  /** A logger named `<this>:<name>` with the same level. */
  child(name: string): Logger {
    return new Logger(`${this.name}:${name}`, this.threshold);
  }

  debug(message: string, data?: unknown): void {
    this.log('debug', message, data);
  }

  info(message: string, data?: unknown): void {
    this.log('info', message, data);
  }

  warn(message: string, data?: unknown): void {
    this.log('warning', message, data);
  }

  error(message: string, data?: unknown): void {
    this.log('error', message, data);
  }

  fatal(message: string, data?: unknown): void {
    this.log('fatal', message, data);
  }

  /** Kept for existing callers; prefer `info`, `warn`, ... */
  fire(message: string, level: LogLevel = 'info'): void {
    this.log(level, message);
  }

  log(level: LogLevel, message: string, data?: unknown): void {
    if (SEVERITY[level] < SEVERITY[this.threshold]) return;
    const record: LogRecord = {
      time: new Date(),
      level,
      logger: this.name,
      message,
      data: serialise(data),
      depth: stepDepth.getStore() ?? 0,
    };
    // A logger must never break the test it observes.
    try {
      WRITERS[level](formatRecord(record));
      const testInfo = currentTestInfo();
      if (!testInfo) return;
      let records = recordsByTest.get(testInfo);
      if (!records) {
        records = [];
        recordsByTest.set(testInfo, records);
      }
      records.push(record);
      if (ANNOTATED.has(level)) {
        testInfo.annotations.push({ type: level, description: `[${this.name}] ${message}` });
      }
    } catch {
      // ignore: console or report unavailable
    }
  }

  /**
   * Run `body` as a named step: a report step inside a test, logged with its duration and outcome.
   * Lines logged inside the body are indented under the step in the execution log.
   */
  async step<T>(title: string, body: () => T | Promise<T>, options: StepOptions = {}): Promise<T> {
    const run = async (): Promise<T> => {
      const depth = stepDepth.getStore() ?? 0;
      this.info(`→ ${title}`, options.data);
      const started = performance.now();
      const elapsed = (): string => `${Math.round(performance.now() - started)}ms`;
      try {
        const result = await stepDepth.run(depth + 1, body);
        this.info(`✓ ${title} (${elapsed()})`);
        return result;
      } catch (error) {
        this.error(`✗ ${title} failed after ${elapsed()}: ${errorMessage(error)}`);
        throw error;
      }
    };
    return currentTestInfo() ? test.step(title, run, { box: options.box }) : run();
  }
}

/** The lines a test has logged so far. */
export function logRecords(testInfo: TestInfo): readonly LogRecord[] {
  return recordsByTest.get(testInfo) ?? [];
}

/** Attach the test's log to the report as `execution-log`; does nothing when the test logged nothing. */
export async function attachLogs(testInfo: TestInfo): Promise<void> {
  const records = logRecords(testInfo);
  if (records.length === 0) return;
  const header = `${testInfo.titlePath.join(' › ')}\nstatus: ${testInfo.status ?? 'unknown'} · ${records.length} lines\n\n`;
  await testInfo.attach('execution-log', {
    body: header + records.map(formatRecord).join('\n') + '\n',
    contentType: 'text/plain',
  });
  recordsByTest.delete(testInfo);
}

export interface LoggerFixtures {
  /** A logger named after the test file, for logging and steps from the test body. */
  log: Logger;
  /** Auto fixture: attaches the execution log to every test that logged something, pass or fail. */
  _executionLog: void;
}

/** Add to any `test`: `base.extend<LoggerFixtures>(loggerFixtures)`. */
export const loggerFixtures: Fixtures<LoggerFixtures> = {
  // eslint-disable-next-line no-empty-pattern -- Playwright's syntax for "no fixtures"
  log: async ({}, use, testInfo) => {
    await use(new Logger(testInfo.titlePath[0]?.replace(/\.(spec|test|setup)\.[jt]s$/, '') ?? 'test'));
  },
  _executionLog: [
    // eslint-disable-next-line no-empty-pattern -- Playwright's syntax for "no fixtures"
    async ({}, use, testInfo) => {
      await use();
      await attachLogs(testInfo);
    },
    { auto: true },
  ],
};
