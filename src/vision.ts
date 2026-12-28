/**
 * Ask a vision-capable OpenAI model about one or more screenshots and get structured findings back.
 */

import fs from 'node:fs';
import path from 'node:path';
import type OpenAI from 'openai';
import { z } from 'zod';
import { getConfig } from './settings.js';

export const VisionSchema = z.strictObject({
  human_language: z.string().describe('What is shown in the screenshot, in one or two sentences.'),
  confidence_level: z.number().min(0).max(100).describe('Overall confidence in the findings, from 0 to 100.'),
  items_found: z.array(z.string()).describe('Distinct visible objects or items, using short noun phrases.'),
  colors: z.array(z.strictObject({ name: z.string().describe('Common name of the visible color.') })),
  names: z.array(z.string()).describe('Names or named entities transcribed exactly as visible.'),
  dates: z.array(z.string()).describe('Dates transcribed exactly as visible, without guessing a format.'),
});

export type VisionResult = z.infer<typeof VisionSchema>;

const INSTRUCTIONS =
  'Analyze every attached image. Identify visible objects, prominent colors, names or named entities, and dates. ' +
  'Report only evidence supported by the images. Preserve visible spelling and date formatting, omit duplicates, ' +
  'and use an empty list when a category has no findings. Assign an overall confidence that reflects image quality and ambiguity.';

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

/** A file path or an existing `data:image/...` URI, as a data URI. */
export function encodeImage(image: string): string {
  if (image.startsWith('data:image/')) {
    return image;
  }
  const mime = MIME[path.extname(image).toLowerCase()];
  if (!mime) {
    throw new Error(`Unsupported image type: ${image}`);
  }
  if (!fs.existsSync(image)) {
    throw new Error(`Image file not found: ${path.resolve(image)}`);
  }
  return `data:${mime};base64,${fs.readFileSync(image).toString('base64')}`;
}

const imagePart = (image: string): OpenAI.Chat.ChatCompletionContentPartImage => ({
  type: 'image_url',
  image_url: { url: encodeImage(image) },
});

/**
 * The prompt followed by the images. With `referenceImages`, two labelled groups are sent:
 * the reference (expected) images first, then the actual images under test, so the model
 * can tell which is which.
 */
export function buildVisionMessages(
  prompt: string,
  images: string[],
  instructions: string = INSTRUCTIONS,
  referenceImages: string[] = [],
): OpenAI.Chat.ChatCompletionMessageParam[] {
  const imageParts: OpenAI.Chat.ChatCompletionContentPart[] =
    referenceImages.length === 0
      ? images.map(imagePart)
      : [
          { type: 'text', text: `REFERENCE (expected), ${referenceImages.length} image(s):` },
          ...referenceImages.map(imagePart),
          { type: 'text', text: `ACTUAL (under test), ${images.length} image(s):` },
          ...images.map(imagePart),
        ];
  return [
    { role: 'system', content: instructions },
    { role: 'user', content: [{ type: 'text', text: prompt }, ...imageParts] },
  ];
}

/** OPENAI_MODEL may carry a LiteLLM-style provider prefix such as `openai/`. */
export function modelName(model: string): string {
  return model.replace(/^openai\//, '');
}

/** A strict Zod object as an OpenAI strict JSON schema (without the `$schema` key OpenAI rejects). */
export function strictJsonSchema(schema: z.ZodObject): Record<string, unknown> {
  const { $schema: _, ...json } = z.toJSONSchema(schema) as Record<string, unknown>;
  return json;
}

export interface OpenAIConnection {
  client?: OpenAI;
  /** Overrides OPENAI_MODEL. */
  model?: string;
}

/** The client and model name to call, from the request or from settings. */
export async function connect({ client, model }: OpenAIConnection = {}): Promise<{ openai: OpenAI; model: string }> {
  const config = getConfig();
  const configured = model ?? config.OPENAI_MODEL;
  if (!configured) {
    throw new Error('OPENAI_MODEL is required for the vision agent');
  }
  // Imported here so `import 'cellenium'` does not load the OpenAI SDK for tests that never use vision.
  const openai = client ?? new (await import('openai')).default({ apiKey: config.OPENAI_API_KEY });
  return { openai, model: modelName(configured) };
}

export interface ImageAnalysisRequest<S extends z.ZodObject> extends OpenAIConnection {
  /** Strict Zod object the model must fill; it is sent as an OpenAI strict JSON schema. */
  schema: S;
  /** Name of that JSON schema (letters, digits and underscores). */
  schemaName: string;
  /** System instructions: what to look for and how to judge it. */
  instructions: string;
  prompt: string;
  /** File paths or `data:image/...` URIs. */
  images: string[];
  /** Expected-looking sample images to compare `images` against; sent first and labelled REFERENCE. */
  referenceImages?: string[];
}

/** Ask a vision model about images and get an answer validated against any strict Zod object schema. */
export async function analyzeImages<S extends z.ZodObject>(request: ImageAnalysisRequest<S>): Promise<z.output<S>> {
  const { openai, model } = await connect(request);
  const completion = await openai.chat.completions.create({
    model,
    messages: buildVisionMessages(request.prompt, request.images, request.instructions, request.referenceImages),
    response_format: {
      type: 'json_schema',
      json_schema: { name: request.schemaName, strict: true, schema: strictJsonSchema(request.schema) },
    },
  });
  const content = completion.choices[0]?.message.content;
  if (!content) {
    throw new Error('the vision model returned no content');
  }
  return request.schema.parse(JSON.parse(content));
}

/** `referenceImages` are sent first, labelled REFERENCE, for prompts that compare against an expected look. */
export async function runVisionAgent(
  prompt: string,
  images: string[],
  client?: OpenAI,
  referenceImages?: string[],
): Promise<VisionResult> {
  return analyzeImages({
    schema: VisionSchema,
    schemaName: 'vision',
    instructions: INSTRUCTIONS,
    prompt,
    images,
    referenceImages,
    client,
  });
}
