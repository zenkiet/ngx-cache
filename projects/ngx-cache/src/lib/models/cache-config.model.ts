import { Signal, Type } from '@angular/core';
import { Observable } from 'rxjs';

export type CachePage = string | RegExp;

export type CacheStorageKind = 'memory' | 'indexed-db';

export type CacheScope = string | Observable<string | undefined> | Signal<string | undefined>;

export interface CacheIndexedDbOptions {
  /**
   * IndexedDB database name. Default: `'ngx-cache'`.
   * The object store name inside it is fixed (`'requests'`).
   */
  dbName?: string;

  /**
   * Maximum persisted entries; the startup sweep evicts oldest-first
   * (by `persistedAt`) beyond this bound. Default: `200`.
   */
  maxEntries?: number;
}

export interface CacheConfig {
  enabled?: boolean;
  debug?: boolean;
  version?: string;
  scope?: CacheScope | (() => CacheScope);

  include?: CachePage[];
  exclude?: CachePage[];

  storage?: CacheStorageKind | Type<CacheStorage>;

  storageFactory?: () => CacheStorage;

  ttl?: number;

  indexedDb?: CacheIndexedDbOptions;
}
