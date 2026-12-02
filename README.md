# Orbit — GitHub Analytics Dashboard

> **[▶ Open Orbit demo](https://harshith-orbit-analytics.onrender.com/)** · [Engineering case studies](https://harshith29122004-lgtm.github.io/portfolio/#work) · [Automated checks](https://github.com/harshith29122004-lgtm/github-analytics-dashboard/actions)
>
> Explore a public GitHub profile, paginated repositories and interactive charts. Free-hosted API; public GitHub rate limits apply.

[![Actual browser capture of Orbit](https://raw.githubusercontent.com/harshith29122004-lgtm/portfolio/main/assets/screenshots/orbit.webp)](https://harshith-orbit-analytics.onrender.com/)


A full-stack analytics dashboard that consumes the GitHub REST API and turns public profile and repository data into interactive charts and paginated repository views.

**Live data provider:** GitHub REST API. This first release focuses on one integration rather than pretending to support Stripe or multiple providers.

## Features

- Search any public GitHub username.
- Profile metrics: public repositories, followers and following.
- Repository metrics: stars, forks, open issues and last update.
- Interactive charts for primary languages and repository update activity.
- Server-side pagination (10 repositories per page by default).
- 60-second in-memory TTL cache with LRU-style eviction.
- In-flight request coalescing to avoid duplicate concurrent upstream requests.
- Parallel profile and repository requests.
- Input validation, request timeout, API error mapping and optional server-side token.
- Cache visibility via the `X-Cache` response header (`HIT`, `MISS`, `COALESCED`).

## Architecture

```text
React + TypeScript + Recharts
          |
          | GET /api/dashboard?username=...&page=...
          v
Express API
  |-- Zod query validation
  |-- TTL/LRU cache + request coalescing
  |-- GitHub REST API (parallel profile + repo requests)
  |-- response shaping and pagination metadata
          |
          v
GitHub REST API
```

The GitHub token, when configured, is read only by the Node server. It is never sent to the browser.

## Run locally

Requirements: Node.js 20+ and npm.

```bash
git clone https://github.com/harshith29122004-lgtm/github-analytics-dashboard.git
cd github-analytics-dashboard
npm install
cp .env.example .env
```

A token is optional for public data, but GitHub's unauthenticated rate limit is lower. Create a fine-grained personal access token with no repository permissions for public profile reads, then place it in the server-side `.env` file:

```dotenv
GITHUB_TOKEN=github_pat_your_token
API_PORT=8789
CLIENT_ORIGIN=http://127.0.0.1:5173
```

Start both services:

```bash
npm run dev
```

Open http://127.0.0.1:5173. Search for a public username (the default is `torvalds`).

## Tests and production build

```bash
npm test
npm run build
npm start
```

The production server serves the API on port 8789. Deploy the built frontend with a reverse proxy that routes `/api/*` to the Node server, or adapt the hosting setup to serve the static `dist` directory.

## API

`GET /api/health` — health check.

`GET /api/dashboard?username=torvalds&page=1&perPage=10` — profile, summary, repositories, chart aggregates and pagination metadata.

Response caching is private and short-lived. The in-memory cache is per process; multi-instance deployments should replace it with Redis or another shared cache. A cache refresh control bypasses only the browser's local display and should be treated as a new query; the server-side TTL remains the authoritative cache.

## Engineering notes and limitations

- The activity chart groups the repositories on the current page by their `updated_at` month. It is not a complete commit-activity history.
- Star and fork totals shown in the cards are for the currently loaded page; the profile repository count is the account-wide public count.
- The GitHub API's `Link` header is used to estimate the last page. Some API responses may omit a last-page link.
- The cache is process-local and resets on server restart.
- No user login is required; only public GitHub data is queried.
- The optional token must never be exposed with a `VITE_` prefix or committed to Git.
- For production, add a shared cache, distributed rate limiting, structured observability and deployment-specific CORS configuration.

## Tech stack

React, TypeScript, Vite, Express, GitHub REST API, Recharts, Zod, Node.js.

## License

MIT.
