const DEFAULT_CACHE_NAME = 'minotaur-engine-assets-v1';

async function openCacheSafe(cacheName: string): Promise<Cache | null> {
  if (typeof globalThis.caches === 'undefined') return null;
  try {
    return await globalThis.caches.open(cacheName);
  } catch {
    return null;
  }
}

async function fetchWithCache(url: string, cacheName = DEFAULT_CACHE_NAME): Promise<Response> {
  const cache = await openCacheSafe(cacheName);
  if (cache) {
    try {
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        return cached;
      }
    } catch {
      // Fall through to live network fetch.
    }
  }

  const response = await fetch(url, { mode: 'cors' });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url} (${response.status} ${response.statusText})`);
  }

  if (cache) {
    try {
      await cache.put(url, response.clone());
    } catch {
      // Ignore cache write failures (e.g. opaque response or sandbox quota).
    }
  }
  return response;
}

export async function fetchCachedArrayBuffer(
  url: string,
  cacheName = DEFAULT_CACHE_NAME,
): Promise<ArrayBuffer> {
  const response = await fetchWithCache(url, cacheName);
  return response.arrayBuffer();
}

export async function fetchCachedText(
  url: string,
  cacheName = DEFAULT_CACHE_NAME,
): Promise<string> {
  const response = await fetchWithCache(url, cacheName);
  return response.text();
}

export async function clearEngineAssetCache(cacheName = DEFAULT_CACHE_NAME): Promise<void> {
  if (typeof globalThis.caches === 'undefined') return;
  try {
    await globalThis.caches.delete(cacheName);
  } catch {
    // Ignore restricted environments.
  }
}
