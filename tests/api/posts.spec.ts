import { expect, test } from '@playwright/test';
import { envOrDefault } from '../../src/data/env.js';

// Plain @playwright/test: API tests need no browser and no SauceDemo login.
const API_BASE_URL = envOrDefault('API_BASE_URL', 'https://jsonplaceholder.typicode.com');

interface Post {
  userId: number;
  id: number;
  title: string;
  body: string;
}

test.describe('JSONPlaceholder posts API @api', () => {
  test('GET /posts/1 returns post 1 with typed fields', async ({ request }) => {
    const response = await request.get(`${API_BASE_URL}/posts/1`);

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');
    const post = (await response.json()) as Post;
    expect(post).toEqual({
      userId: expect.any(Number),
      id: 1,
      title: expect.any(String),
      body: expect.any(String),
    });
    expect(post.title.length).toBeGreaterThan(0);
  });

  test("GET /posts?userId=1 returns only that user's posts", async ({ request }) => {
    const response = await request.get(`${API_BASE_URL}/posts`, { params: { userId: 1 } });

    expect(response.status()).toBe(200);
    const posts = (await response.json()) as Post[];
    expect(posts.length).toBeGreaterThan(0);
    for (const post of posts) {
      expect(post.userId).toBe(1);
      expect(Number.isInteger(post.id)).toBe(true);
    }
    expect(new Set(posts.map((post) => post.id)).size).toBe(posts.length);
  });

  test('POST /posts echoes the payload and assigns id 101', async ({ request }) => {
    const payload = { userId: 7, title: 'cellenium', body: 'bini was here' };

    const response = await request.post(`${API_BASE_URL}/posts`, { data: payload });

    expect(response.status()).toBe(201);
    expect(await response.json()).toEqual({ ...payload, id: 101 });
  });

  test('GET a missing post returns 404 with an empty object', async ({ request }) => {
    const response = await request.get(`${API_BASE_URL}/posts/99999`);

    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({});
  });
});
