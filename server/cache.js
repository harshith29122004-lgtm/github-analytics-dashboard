export class TTLCache {
  constructor({ ttlMs = 60_000, maxEntries = 200, staleMs = 15 * 60_000, now = Date.now } = {}) {
    this.staleMs = staleMs;
    this.now = now;
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.entries = new Map();
    this.inFlight = new Map();
  }

  get(key) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      if (entry.expiresAt + this.staleMs <= this.now()) this.entries.delete(key);
      return undefined;
    }
    // Refresh insertion order to approximate LRU.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key, value) {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
    while (this.entries.size > this.maxEntries) {
      this.entries.delete(this.entries.keys().next().value);
    }
    return value;
  }

  async remember(key, loader) {
    const cached = this.get(key);
    if (cached !== undefined) return { value: cached, cache: 'HIT' };
    if (this.inFlight.has(key)) {
      const shared = await this.inFlight.get(key);
      return { value: shared.value, cache: shared.cache === 'STALE' ? 'STALE' : 'COALESCED' };
    }
    const stale = this.entries.get(key);
    const pending = Promise.resolve().then(loader).then(value => ({ value, cache: 'MISS' })).catch(error => {
      if (stale && stale.expiresAt + this.staleMs > this.now() && [403, 429, 500, 502, 503, 504].includes(error.status)) {
        return { value: stale.value, cache: 'STALE' };
      }
      throw error;
    });
    this.inFlight.set(key, pending);
    try {
      const result = await pending;
      if (result.cache === 'MISS' && this.inFlight.get(key) === pending) this.set(key, result.value);
      return result;
    } finally {
      if (this.inFlight.get(key) === pending) this.inFlight.delete(key);
    }
  }

  clear() {
    this.entries.clear();
    this.inFlight.clear();
  }
}