import { inject, Service } from '@angular/core';
import { CACHE_CONFIG } from '../tokens';
import { UseStore, clear, createStore, del, delMany, entries, get, keys, set } from 'idb-keyval';
import { CacheEntry, CacheStorage } from '../models';

const DEFAULT_DB_NAME = 'cache-storage';
const DEFAULT_STORE_NAME = 'entries';
const DEFAULT_MAX_ENTRIES = 200;

@Service()
export class IndexedDbCacheStorageStrategy implements CacheStorage {
  private _config = inject(CACHE_CONFIG);

  private _store: UseStore | null = null;
  private _broken = false;
  private _warned = false;

  constructor() {
    const run = (): void => {
      void this._sweep();
    };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(run);
    } else {
      setTimeout(run, 2000);
    }
  }
  persistent?: boolean;
  get<T>(key: string): Promise<CacheEntry<T> | undefined> {
    const store = this._useStore();
    if (!store) {
      return Promise.resolve(undefined);
    }

    return get<CacheEntry<T>>(key, store).catch((error) => {
      this._disable(error);
      return undefined;
    });
  }

  set<T>(key: string, entry: CacheEntry<T>): Promise<void> {
    const store = this._useStore();
    if (!store) {
      return Promise.resolve();
    }

    return set(key, entry, store).catch((error) => this._warnOnce(error));
  }

  delete(key: string): Promise<void> {
    const store = this._useStore();
    if (!store) {
      return Promise.resolve();
    }

    return del(key, store).catch((error) => this._warnOnce(error));
  }

  clear(prefix?: string): Promise<void> {
    const store = this._useStore();
    if (!store) {
      return Promise.resolve();
    }

    if (prefix == null) {
      return clear(store).catch((error) => this._warnOnce(error));
    }

    return keys(store)
      .then((all) =>
        delMany(
          all.filter((key) => typeof key === 'string' && key.startsWith(prefix)),
          store,
        ),
      )
      .catch((error) => this._warnOnce(error));
  }

  private _useStore(): UseStore | null {
    if (this._broken) {
      return null;
    }

    if (!this._store) {
      try {
        const { dbName = DEFAULT_DB_NAME } = this._config.indexedDb ?? {};
        this._store = createStore(dbName, DEFAULT_STORE_NAME);
      } catch (error) {
        this._disable(error);
        return null;
      }
    }

    return this._store;
  }

  private _disable(error: unknown): void {
    this._broken = true;
    this._warnOnce(error);
  }

  private _warnOnce(error: unknown): void {
    if (this._warned) {
      return;
    }
    this._warned = true;
    console.warn('[cache] IndexedDB persistence degraded — running memory-only.', error);
  }

  private async _sweep(): Promise<void> {
    const store = this._useStore();
    if (!store) {
      return;
    }

    try {
      const all = await entries<IDBValidKey, CacheEntry>(store);
      const now = Date.now();

      const stale: IDBValidKey[] = [];
      const live: [IDBValidKey, CacheEntry][] = [];

      for (const [key, entry] of all) {
        const malformed =
          typeof key !== 'string' || !entry || typeof entry.persistedAt !== 'number';
        const expired = !malformed && entry.expiresAt != null && now > entry.expiresAt;
        if (malformed || expired) {
          stale.push(key);
        } else {
          live.push([key, entry]);
        }
      }

      const maxEntries = this._config.indexedDb?.maxEntries ?? DEFAULT_MAX_ENTRIES;
      if (live.length > maxEntries) {
        live.sort((a, b) => a[1].persistedAt - b[1].persistedAt);
        stale.push(...live.slice(0, live.length - maxEntries).map(([key]) => key));
      }

      if (stale.length) {
        await delMany(stale, store);
        if (this._config.debug) {
          console.log(
            '%c[cache] Swept',
            'color: gray; font-weight: bold;',
            `${stale.length} stale entries`,
          );
        }
      }
    } catch (error) {
      this._warnOnce(error);
    }
  }
}
