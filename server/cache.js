export class TTLCache {
  constructor({ ttlMs = 60_000, maxEntries = 200 } = {}) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.entries = new Map();
    this.inFlight = new Map();
  }

  get(key) {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    // Refresh insertion order to approximate LRU.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key, value) {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });
    while (this.entries.size > this.maxEntries) {
      this.entries.delete(this.entries.keys().next().value);
    }
    return value;
  }

  async remember(key, loader) {
    const cached = this.get(key);
    if (cached !== undefined) return { value: cached, cache: 'HIT' };
    if (this.inFlight.has(key)) {
      return { value: await this.inFlight.get(key), cache: 'COALESCED' };
    }
    const pending = Promise.resolve().then(loader);
    this.inFlight.set(key, pending);
    try {
      const value = await pending;
      this.set(key, value);
      return { value, cache: 'MISS' };
    } finally {
      this.inFlight.delete(key);
    }
  }

  clear() {
    this.entries.clear();
  }
}