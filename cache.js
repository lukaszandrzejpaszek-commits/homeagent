// A small browser-storage cache. Saving is best effort: a full or blocked storage never breaks a search.
const KEY = 'homeagent.cache.v1';
export const DAY = 24 * 60 * 60 * 1000;
const KEEP_FOR = 30 * DAY;

export function createCache(storage, { now = Date.now, maxLength = 2_000_000 } = {}) {
  let entries = {};
  try {
    const saved = JSON.parse(storage.getItem(KEY) || '{}');
    entries = Object.fromEntries(Object.entries(saved).filter(([, entry]) => now() - entry.at < KEEP_FOR));
  } catch { /* unreadable cache: start again */ }

  function persist() {
    const oldestFirst = Object.keys(entries).sort((a, b) => entries[a].at - entries[b].at);
    let text = JSON.stringify(entries);
    while (oldestFirst.length) {
      if (text.length <= maxLength) {
        try { storage.setItem(KEY, text); return; } catch { /* storage full: drop older entries */ }
      }
      for (const key of oldestFirst.splice(0, Math.ceil(oldestFirst.length / 4))) delete entries[key];
      text = JSON.stringify(entries);
    }
  }

  return {
    // Returns { at, value } however old it is, so callers decide what is still fresh.
    get: key => entries[key] || null,
    fresh: (key, maxAge) => entries[key] && now() - entries[key].at < maxAge ? entries[key] : null,
    set(key, value) {
      entries[key] = { at: now(), value };
      persist();
    },
    clear() {
      entries = {};
      try { storage.removeItem(KEY); } catch { /* nothing to remove */ }
    }
  };
}
