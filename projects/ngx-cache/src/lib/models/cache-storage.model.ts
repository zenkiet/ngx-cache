export interface CacheEntry<T = unknown> {
  value: T;
  persistedAt: number;
  expiresAt: number | null;
}

export interface CacheStorage {
  readonly persistent?: boolean;
  get<T>(key: string): Promise<CacheEntry<T> | undefined>;
  set<T>(key: string, entry: CacheEntry<T>): Promise<void>;
  delete(key: string): Promise<void>;
  clear(prefix?: string): Promise<void>;
}
