import type { Page } from '@playwright/test';
import { z } from 'zod';
import { defineTool, type AgentTool } from '../agent.js';

/** Roles bini may target; the model picks names from the `read_page` accessibility tree. */
const ROLES = ['button', 'link', 'textbox', 'combobox', 'checkbox', 'option', 'img', 'heading'] as const;

const target = {
  role: z.enum(ROLES).describe('ARIA role of the element, as shown by read_page.'),
  name: z.string().describe('Accessible name of the element, exactly as shown by read_page.'),
};

/** Short action timeout so a wrong guess comes back to the model as an error instead of eating the test timeout. */
const ACTION_TIMEOUT_MS = 5_000;

/**
 * Tools that let the model look at and drive one Playwright page.
 * Elements are addressed by role and accessible name, like `page.getByRole`, so every action
 * the model takes is one a test author would write too.
 */
export function browserTools(page: Page): AgentTool[] {
  return [...lookTools(page), ...actTools(page)];
}

function lookTools(page: Page): AgentTool[] {
  return [
    defineTool({
      name: 'screenshot',
      description: 'Take a screenshot of the visible viewport to see the page as a user does.',
      parameters: z.strictObject({}),
      run: async () => {
        const png = await page.screenshot({ animations: 'disabled' });
        return { text: `Screenshot of ${page.url()}`, images: [`data:image/png;base64,${png.toString('base64')}`] };
      },
    }),
    defineTool({
      name: 'read_page',
      description:
        'Read the accessibility tree of the page: roles, names and text of every element. Use it to find targets.',
      parameters: z.strictObject({}),
      run: async () => `URL: ${page.url()}\n${await page.locator('body').ariaSnapshot()}`,
    }),
  ];
}

function actTools(page: Page): AgentTool[] {
  const byRole = ({ role, name }: { role: (typeof ROLES)[number]; name: string }) =>
    page.getByRole(role, { name, exact: true }).first();

  return [
    defineTool({
      name: 'click',
      description: 'Click the element with this role and accessible name.',
      parameters: z.strictObject(target),
      run: async (args) => {
        await byRole(args).click({ timeout: ACTION_TIMEOUT_MS });
        return `Clicked ${args.role} "${args.name}". URL is now ${page.url()}`;
      },
    }),
    defineTool({
      name: 'fill',
      description: 'Type a value into the text box with this accessible name, replacing its content.',
      parameters: z.strictObject({ name: target.name, value: z.string().describe('Text to type.') }),
      run: async ({ name, value }) => {
        await byRole({ role: 'textbox', name }).fill(value, { timeout: ACTION_TIMEOUT_MS });
        return `Filled textbox "${name}"`;
      },
    }),
    defineTool({
      name: 'select_option',
      description: 'Choose an option, by its visible label, in the combobox with this accessible name.',
      parameters: z.strictObject({ name: target.name, option: z.string().describe('Visible label of the option.') }),
      run: async ({ name, option }) => {
        await byRole({ role: 'combobox', name }).selectOption({ label: option }, { timeout: ACTION_TIMEOUT_MS });
        return `Selected "${option}" in combobox "${name}"`;
      },
    }),
    defineTool({
      name: 'goto',
      description: 'Navigate to a path on the site under test, such as /inventory.html.',
      parameters: z.strictObject({ path: z.string().describe('Path starting with "/".') }),
      run: async ({ path }) => {
        if (!path.startsWith('/')) {
          throw new Error('path must start with "/"; bini stays on the site under test');
        }
        await page.goto(path);
        return `Navigated to ${page.url()}`;
      },
    }),
  ];
}
