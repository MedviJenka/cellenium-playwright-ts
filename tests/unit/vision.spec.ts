import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { z } from 'zod';
import { buildVisionMessages, encodeImage, modelName, VisionSchema } from '../../src/vision.js';
import { tempDir } from './helpers.js';

test('images are sent as data URIs after the prompt', ({}, testInfo) => {
  const image = path.join(tempDir(testInfo), 'shot.png');
  fs.writeFileSync(image, 'png-bytes');

  const [, user] = buildVisionMessages('what is displayed?', [image, 'data:image/jpeg;base64,AAAA']);

  expect(user?.content).toEqual([
    { type: 'text', text: 'what is displayed?' },
    { type: 'image_url', image_url: { url: `data:image/png;base64,${Buffer.from('png-bytes').toString('base64')}` } },
    { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } },
  ]);
});

test('missing and unsupported images are rejected', () => {
  expect(() => encodeImage('nope.png')).toThrow('Image file not found');
  expect(() => encodeImage('notes.txt')).toThrow('Unsupported image type');
});

test('LiteLLM provider prefix is dropped from the model name', () => {
  expect(modelName('openai/gpt-5.5')).toBe('gpt-5.5');
  expect(modelName('gpt-5.5')).toBe('gpt-5.5');
});

test('response schema satisfies OpenAI strict mode', () => {
  const schema = z.toJSONSchema(VisionSchema) as {
    required: string[];
    properties: object;
    additionalProperties: boolean;
  };
  expect(schema.additionalProperties).toBe(false);
  expect(schema.required.sort()).toEqual(Object.keys(schema.properties).sort());
});

test('reference images are sent first, each group labelled', () => {
  const [, user] = buildVisionMessages('same product?', ['data:image/png;base64,ACTUAL'], 'judge', [
    'data:image/png;base64,REF',
  ]);

  expect(user?.content).toEqual([
    { type: 'text', text: 'same product?' },
    { type: 'text', text: 'REFERENCE (expected), 1 image(s):' },
    { type: 'image_url', image_url: { url: 'data:image/png;base64,REF' } },
    { type: 'text', text: 'ACTUAL (under test), 1 image(s):' },
    { type: 'image_url', image_url: { url: 'data:image/png;base64,ACTUAL' } },
  ]);
});
