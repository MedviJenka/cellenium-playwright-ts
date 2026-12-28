import { expect, test } from '@playwright/test';
import { formatRecord, Logger, logRecords, redact } from '../../src/logger.js';

test('redact masks sensitive keys at any depth and flattens errors', () => {
  const circular: Record<string, unknown> = { name: 'loop' };
  circular.self = circular;

  expect(redact({ username: 'u', password: 'p', nested: { apiKey: 'k', token: 't', keep: 1 } })).toEqual({
    username: 'u',
    password: '***',
    nested: { apiKey: '***', token: '***', keep: 1 },
  });
  expect(redact(circular)).toEqual({ name: 'loop', self: '[Circular]' });
  expect(redact(new Error('boom'))).toMatchObject({ name: 'Error', message: 'boom' });
});

test('records lines for the running test, honouring the level', ({}, testInfo) => {
  const log = new Logger('unit', 'info');
  log.debug('hidden');
  log.info('shown', { password: 'secret_sauce', user: 'standard_user' });
  log.warn('careful');

  const records = logRecords(testInfo);
  expect(records.map((record) => record.message)).toEqual(['shown', 'careful']);
  expect(records[0]?.data).toBe('{"password":"***","user":"standard_user"}');
  expect(testInfo.annotations).toContainEqual({ type: 'warning', description: '[unit] careful' });
});

test('step logs start, nesting and duration, and rethrows failures', async ({}, testInfo) => {
  const log = new Logger('unit', 'info');

  const value = await log.step('outer', () => {
    log.info('inside');
    return 42;
  });
  await expect(log.step('broken', () => Promise.reject(new Error('nope')))).rejects.toThrow('nope');

  expect(value).toBe(42);
  const lines = logRecords(testInfo).map(formatRecord);
  expect(lines[0]).toMatch(/INFO {4}\[unit\] → outer$/);
  expect(lines[1]).toMatch(/\[unit\] {3}inside$/);
  expect(lines[2]).toMatch(/✓ outer \(\d+ms\)$/);
  expect(lines.at(-1)).toMatch(/ERROR {3}\[unit\] ✗ broken failed after \d+ms: nope$/);
});
