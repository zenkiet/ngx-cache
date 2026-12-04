import { DestroyRef, effect, inject, isSignal, Service, signal, Signal } from '@angular/core';
import {
  catchError,
  defer,
  EMPTY,
  from,
  isObservable,
  Observable,
  of,
  shareReplay,
  Subscription,
  switchMap,
  tap,
  timeout,
} from 'rxjs';
import { CACHE_CONFIG, CACHE_STORAGE } from '../tokens';
import { Router } from '@angular/router';
import { CacheConfig, CacheEntry, CachePage } from '../models';
import { toSignal } from '@angular/core/rxjs-interop';

interface CacheRecord {
  stream$: Observable<unknown>;
  expiredAt: number | null;
}

@Service()
export class CacheService {
  private store = new Map<string, CacheRecord>();

  private _config = inject(CACHE_CONFIG);
  private _storage = inject(CACHE_STORAGE);
  private _router = inject(Router, { optional: true });

  private _scope: Signal<string | undefined> | null = null;

  get scope(): string | null {
    const raw = this._scope?.();
    return typeof raw === 'string' && raw !== '' ? raw : null;
  }

  constructor() {
    this._scope = this._normalizeScope(this._config.scope);

    /**
     * Watch scope changes
     */
    let previous: string | null = null;
    if (this._scope) {
      const raw = this.scope;
      effect(() => {
        const current = typeof this.scope === 'string' && raw !== '' ? raw : null;
        if (current === null) {
          return;
        }
        if (previous !== null && previous !== current) {
          this.store.clear();
          this._log('Scope changed — memory tier cleared', 'orange', `${previous} -> ${current}`);
        }
        previous = current;
      });
    }
  }

  wrap<T>(key: string, factory: () => Observable<T>): Observable<T> {
    if (!this._config.enabled || this.scope === null || !this._isCacheablePage()) {
      return factory();
    }

    const cacheKey = this._cacheKey(key, this.scope);

    const hit = this.store.get(cacheKey);

    if (hit) {
      if (this._isFresh(hit.expiredAt)) {
        this._log('Hit', 'green', cacheKey);
        return hit.stream$ as Observable<T>;
      }

      this.store.delete(cacheKey);
      this._storage.delete(cacheKey);
    }

    const record: CacheRecord = { stream$: EMPTY, expiredAt: null };

    const isCurrent = (): boolean => this.store.get(cacheKey) === record;

    record.stream$ = defer(() =>
      from(this._storage.get<T>(cacheKey)).pipe(
        timeout({ first: 300, with: () => of(undefined) }),
        catchError(() => of(undefined)),
      ),
    ).pipe(
      switchMap((entry) => {
        if (
          entry !== undefined &&
          this._isFresh(entry.expiresAt, entry.persistedAt) &&
          isCurrent()
        ) {
          record.expiredAt = entry.expiresAt;
          this._log('Restored', 'teal', cacheKey);
          return of(entry.value);
        }

        if (entry !== undefined) {
          this._storage.delete(cacheKey);
        }

        return factory().pipe(
          tap((value) => {
            record.expiredAt = this._config.ttl != null ? Date.now() + this._config.ttl : null;
            console.log(value);
            // this._persist(cacheKey, value, record.expiredAt, isCurrent);
          }),
        );
      }),
      tap({
        error: () => {
          if (isCurrent()) {
            this.store.delete(cacheKey);
          }
        },
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
    );

    this.store.set(cacheKey, record);
    this._log('Miss', 'blue', cacheKey);

    return record.stream$ as Observable<T>;
  }

  private _isFresh(expiredAt: number | null, persistedAt?: number): boolean {
    if (persistedAt !== undefined && persistedAt > Date.now() + 60_000) {
      return false;
    }
    return expiredAt == null || Date.now() <= expiredAt;
  }

  clearAll(): Promise<void> {
    this.store.clear();
    const cleared = this._storage.clear();
    this._log('Cleared cache', 'purple');
    return cleared;
  }

  clearOn(trigger$: Observable<unknown>, destroyRef?: DestroyRef): Subscription {
    const sub = trigger$.subscribe(() => this.clearAll());
    destroyRef?.onDestroy(() => sub.unsubscribe());
    return sub;
  }

  private _normalizeScope(scope: CacheConfig['scope']): Signal<string | undefined> | null {
    if (scope == null) {
      return null;
    }
    if (typeof scope === 'string') {
      return signal(scope).asReadonly();
    }
    if (isSignal(scope)) {
      return scope as Signal<string>;
    }
    if (isObservable(scope)) {
      return toSignal(scope, { initialValue: undefined });
    }

    if (typeof scope === 'function') {
      return this._normalizeScope(scope());
    }

    return null;
  }

  private _persist(
    key: string,
    value: unknown,
    expiresAt: number | null,
    isCurrent: () => boolean,
  ): void {
    if (this._storage.persistent === false || !isCurrent() || value == null) {
      return;
    }

    try {
      const snapshot =
        typeof structuredClone === 'function'
          ? structuredClone(value)
          : JSON.parse(JSON.stringify(value));
      const entry: CacheEntry = { value: snapshot, persistedAt: Date.now(), expiresAt };
      this._storage.set(key, entry).then(
        () => this._log('Persisted', 'blue', key),
        () => undefined,
      );
    } catch {
      this._log('Failed to persist', 'red', key);
    }
  }

  private _scopePrefix(scope: string): string {
    const { version } = this._config;
    return version ? `v${version}::${scope}::` : `${scope}::`;
  }

  private _cacheKey(key: string, scope: string | null): string {
    if (scope !== null) {
      return this._scopePrefix(scope) + key;
    }
    const { version } = this._config;
    return version ? `v${version}::${key}` : key;
  }

  private _log(label: string, color: string, ...args: unknown[]): void {
    if (!this._config.debug) {
      return;
    }
    console.log(`%c[cache] ${label}`, `color: ${color}; font-weight: bold;`, ...args);
  }

  private _isCacheablePage(): boolean {
    const { include, exclude } = this._config;
    if (!include?.length && !exclude?.length) {
      return true;
    }

    const url = (this._router?.url ?? '').split(/[?#]/)[0];

    if (exclude?.some((page) => this._matches(url, page))) {
      return false;
    }

    if (include?.length) {
      return include.some((page) => this._matches(url, page));
    }

    return true;
  }

  private _matches(url: string, page: CachePage): boolean {
    if (page instanceof RegExp) {
      return page.test(url);
    }
    return url === page || url.startsWith(`${page}/`);
  }
}
