/**
 * Counts wrong attempts per key (an email, a tree) in memory.
 * Not per IP address: the site reaches the API through one proxy, so a whole
 * family can share an address.
 */
function createLimiter({ max, windowMs }) {
  const misses = new Map();

  const current = (key) => {
    const entry = misses.get(key);
    if (entry && entry.until > Date.now()) return entry;
    misses.delete(key);
    return null;
  };

  return {
    blocked: (key) => (current(key)?.count || 0) >= max,
    miss: (key) => {
      if (misses.size > 10000) misses.clear();
      const entry = current(key) || { count: 0, until: Date.now() + windowMs };
      entry.count += 1;
      misses.set(key, entry);
    },
    clear: (key) => misses.delete(key),
  };
}

module.exports = { createLimiter };
