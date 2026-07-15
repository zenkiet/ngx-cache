import { InjectionToken } from '@angular/core';
import { CacheConfig, CacheStorage } from '../models';
import { MemoryCacheStorageStrategy } from '../strategies/memory-cache-storage.strategy';

export const CACHE_CONFIG = new InjectionToken<CacheConfig>('CACHE_CONFIG', {
  providedIn: 'root',
  factory: () => ({ enabled: false, debug: false }),
});

export const CACHE_STORAGE = new InjectionToken<CacheStorage>('CACHE_STORAGE', {
  providedIn: 'root',
  factory: () => new MemoryCacheStorageStrategy(),
});
