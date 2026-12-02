import express from 'express';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import { z } from 'zod';
import { TTLCache } from './cache.js';

const app = express();
const PORT = Number(process.env.PORT || process.env.API_PORT || 8789);
const GITHUB_API = 'https://api.github.com';
const cache = new TTLCache({ ttlMs: 60_000, maxEntries: 250 });
const querySchema = z.object({
  username: z.string().trim().min(1).max(39).regex(/^[a-zA-Z0-9-]+$/),
  page: z.coerce.number().int().min(1).max(100).default(1),
  perPage: z.coerce.number().int().min(5).max(50).default(10),
});

app.disable('x-powered-by');
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://127.0.0.1:5173' }));
app.use(express.json({ limit: '8kb' }));

async function githubGet(path, params = {}) {
  const url = new URL(GITHUB_API + path);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
  const response = await fetch(url, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Orbit-GitHub-Analytics',
      ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const error = new Error(response.status === 404 ? 'GitHub user not found.' :
      response.status === 403 ? 'GitHub API rate limit reached. Add a GitHub token on the server and retry.' :
      `GitHub API returned ${response.status}.`);
    error.status = response.status;
    error.retryAfter = response.headers.get('retry-after');
    throw error;
  }
  return { data: await response.json(), headers: response.headers };
}

function getLastPage(linkHeader) {
  if (!linkHeader) return null;
  const last = linkHeader.split(',').map((part) => part.trim()).find((part) => part.endsWith('rel="last"'));
  if (!last) return null;
  const match = last.match(/[?&]page=(\d+)/);
  return match ? Number(match[1]) : null;
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok', provider: 'GitHub REST API' }));

app.get('/api/dashboard', async (req, res) => {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid username or pagination parameters.' });
  const { username, page, perPage } = parsed.data;
  const key = `dashboard:${username.toLowerCase()}:${page}:${perPage}`;

  try {
    const result = await cache.remember(key, async () => {
      const [userResult, reposResult] = await Promise.all([
        githubGet(`/users/${encodeURIComponent(username)}`),
        githubGet(`/users/${encodeURIComponent(username)}/repos`, {
          page, per_page: perPage, sort: 'updated', direction: 'desc',
        }),
      ]);
      const repos = reposResult.data.map((repo) => ({
        id: repo.id,
        name: repo.name,
        fullName: repo.full_name,
        description: repo.description,
        language: repo.language,
        stars: repo.stargazers_count,
        forks: repo.forks_count,
        openIssues: repo.open_issues_count,
        updatedAt: repo.updated_at,
        htmlUrl: repo.html_url,
        isPrivate: repo.private,
      }));
      const languageCounts = {};
      const activity = {};
      for (const repo of repos) {
        if (repo.language) languageCounts[repo.language] = (languageCounts[repo.language] || 0) + 1;
        if (repo.updatedAt) {
          const month = repo.updatedAt.slice(0, 7);
          activity[month] = (activity[month] || 0) + 1;
        }
      }
      const languageBreakdown = Object.entries(languageCounts)
        .map(([language, count]) => ({ language, count }))
        .sort((a, b) => b.count - a.count);
      const activityTrend = Object.entries(activity)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, updated]) => ({ month, updated }));
      return {
        profile: {
          login: userResult.data.login,
          name: userResult.data.name,
          avatarUrl: userResult.data.avatar_url,
          bio: userResult.data.bio,
          followers: userResult.data.followers,
          following: userResult.data.following,
          publicRepos: userResult.data.public_repos,
          htmlUrl: userResult.data.html_url,
        },
        summary: {
          publicRepos: userResult.data.public_repos,
          followers: userResult.data.followers,
          following: userResult.data.following,
          starsOnPage: repos.reduce((sum, repo) => sum + repo.stars, 0),
          forksOnPage: repos.reduce((sum, repo) => sum + repo.forks, 0),
        },
        repos,
        charts: { languageBreakdown, activityTrend },
        pagination: {
          page,
          perPage,
          totalPages: getLastPage(reposResult.headers.get('link')),
          hasNextPage: repos.length === perPage,
        },
        fetchedAt: new Date().toISOString(),
      };
    });
    res.set('X-Cache', result.cache);
    res.set('Cache-Control', 'private, max-age=30');
    res.json(result.value);
  } catch (error) {
    const status = error.status === 404 ? 404 : error.status === 403 ? 429 : 502;
    if (error.retryAfter) res.set('Retry-After', error.retryAfter);
    res.status(status).json({ error: error.message || 'Unable to fetch GitHub data.' });
  }
});

// Serve the compiled Vite UI from the same origin as the API.
app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))));
app.listen(PORT, process.env.PORT ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Orbit API listening at http://127.0.0.1:${PORT}`);
});