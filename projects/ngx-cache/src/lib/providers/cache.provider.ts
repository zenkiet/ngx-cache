import { EnvironmentProviders, Provider, makeEnvironmentProviders } from '@angular/core';
import { CacheConfig } from '../models';
import { CACHE_CONFIG, CACHE_STORAGE } from '../tokens';
import { IndexedDbCacheStorageStrategy } from '../strategies/indexdb-cache-storage.strategy';
import { MemoryCacheStorageStrategy } from '../strategies';

/**
 * Configure the SignalR cache at the application (environment) provider level.
 *
 * @example
 * provideSignalrCache({
 *   debug: !environment.production,
 *   // persist across sessions via IndexedDB:
 *   storage: 'indexed-db',
 *   // namespace every key by app release and active tenant
 *   // (`v<version>::<scope>::<key>`):
 *   version: environment.version,
 *   scope: () => inject(StoreService).store$.pipe(map((s) => s?.id)),
 *   // optionally expire entries on their own:
 *   ttl: 30 * 60 * 1000,
 *   // only cache these pages:
 *   include: ['/dashboard/overview', /\/pos-express\//],
 *   // ...or cache everything except these:
 *   exclude: ['/dashboard/settings'],
 * })
 *
 * @example
 * // Custom storage strategy (any SignalrCacheStorage implementation):
 * provideSignalrCache({ storage: MyCapacitorPreferencesStorage })
 * provideSignalrCache({ storageFactory: () => inject(MyStorageService).asSignalrCacheStorage() })
 */
export function provideSignalrCache(config: CacheConfig = {}): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: CACHE_CONFIG,
      useValue: { enabled: true, debug: false, ...config },
    },
    storageProvider(config),
  ]);
}

function storageProvider(config: CacheConfig): Provider {
  if (config.storageFactory) {
    return { provide: CACHE_STORAGE, useFactory: config.storageFactory };
  }

  if (typeof config.storage === 'function') {
    return { provide: CACHE_STORAGE, useClass: config.storage };
  } else if (config.storage === 'memory') {
    return { provide: CACHE_STORAGE, useClass: MemoryCacheStorageStrategy };
  } else {
    return { provide: CACHE_STORAGE, useClass: IndexedDbCacheStorageStrategy };
  }
}
