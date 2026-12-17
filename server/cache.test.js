import test from 'node:test';
import assert from 'node:assert/strict';
import { TTLCache } from './cache.js';

test('caches a loaded value and reports a hit', async () => {
  const cache = new TTLCache({ ttlMs: 1000 });
  let calls = 0;
  const loader = async () => ({ count: ++calls });
  assert.deepEqual(await cache.remember('repos', loader), { value: { count: 1 }, cache: 'MISS' });
  assert.deepEqual(await cache.remember('repos', loader), { value: { count: 1 }, cache: 'HIT' });
  assert.equal(calls, 1);
});

test('coalesces concurrent requests for the same key', async () => {
  const cache = new TTLCache();
  let calls = 0;
  let release;
  const loader = () => {
    calls += 1;
    return new Promise((resolve) => { release = () => resolve('shared'); });
  };
  const first = cache.remember('same', loader);
  const second = cache.remember('same', loader);
  await new Promise((resolve) => setImmediate(resolve));
  release();
  const results = await Promise.all([first, second]);
  assert.equal(calls, 1);
  assert.deepEqual(results.map((item) => item.value), ['shared', 'shared']);
});

test('evicts the oldest entry when max entries is exceeded', async () => {
  const cache = new TTLCache({ maxEntries: 2 });
  await cache.remember('a', async () => 'A');
  await cache.remember('b', async () => 'B');
  await cache.remember('c', async () => 'C');
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('b'), 'B');
  assert.equal(cache.get('c'), 'C');
});

test('does not cache rejected loaders', async () => {
  const cache = new TTLCache();
  await assert.rejects(cache.remember('bad', async () => { throw new Error('failed'); }));
  assert.equal(cache.get('bad'), undefined);
});

test('serves a bounded stale value on upstream throttling', async () => {
  let now = 0;
  const cache = new TTLCache({ ttlMs: 10, staleMs: 100, now: () => now });
  await cache.remember('a', async () => 'verified data');
  now = 11;
  const unavailable = async () => { throw Object.assign(new Error('limited'), { status: 403 }); };
  assert.deepEqual(await cache.remember('a', unavailable), { value: 'verified data', cache: 'STALE' });
  now = 111;
  await assert.rejects(cache.remember('a', unavailable));
});
test('never returns stale data for a missing profile', async () => {
  let now = 0;
  const cache = new TTLCache({ ttlMs: 10, now: () => now });
  await cache.remember('a', async () => 'old');
  now = 11;
  await assert.rejects(cache.remember('a', async () => { throw Object.assign(new Error('missing'), { status: 404 }); }));
});


test('clear invalidates pending cache writes and does not evict a newer request', async () => {
  const cache = new TTLCache();
  let release;
  const old = cache.remember('profile', () => new Promise(resolve => { release = resolve; }));
  await new Promise(resolve => setImmediate(resolve));
  cache.clear();
  assert.deepEqual(await cache.remember('profile', async () => 'fresh'), { value: 'fresh', cache: 'MISS' });
  release('old');
  assert.equal((await old).value, 'old');
  assert.equal(cache.get('profile'), 'fresh');
});
