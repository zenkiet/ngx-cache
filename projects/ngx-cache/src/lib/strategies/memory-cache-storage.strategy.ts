import { Injectable } from '@angular/core';

import { CacheEntry, CacheStorage } from '../models/cache-storage.model';

@Injectable()
export class MemoryCacheStorageStrategy implements CacheStorage {
  private store = new Map<string, CacheEntry>();

  get<T>(key: string): Promise<CacheEntry<T> | undefined> {
    return Promise.resolve(this.store.get(key) as CacheEntry<T> | undefined);
  }

  set<T>(key: string, entry: CacheEntry<T>): Promise<void> {
    this.store.set(key, entry);
    return Promise.resolve();
  }

  delete(key: string): Promise<void> {
    this.store.delete(key);
    return Promise.resolve();
  }

  clear(prefix?: string): Promise<void> {
    if (prefix == null) {
      this.store.clear();
    } else {
      for (const key of [...this.store.keys()]) {
        if (key.startsWith(prefix)) {
          this.store.delete(key);
        }
      }
    }
    return Promise.resolve();
  }
}
