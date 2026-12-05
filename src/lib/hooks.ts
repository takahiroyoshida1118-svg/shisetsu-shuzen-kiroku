import { liveQuery } from 'dexie';
import { useEffect, useState } from 'preact/hooks';

/**
 * データベースの内容を画面に表示するためのフック。
 * データが変わると自動で画面が更新される。
 */
export function useLive<T>(query: () => Promise<T> | T, deps: unknown[] = []): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: (v) => setValue(() => v),
      error: (e) => console.error(e),
    });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

/** 画面の場所（#/ の後ろ）を読み取る簡単なルーター */
export type Route =
  | { name: 'list' }
  | { name: 'new' }
  | { name: 'detail'; id: number }
  | { name: 'edit'; id: number }
  | { name: 'settings' }
  | { name: 'export' }
  | { name: 'backup' }
  | { name: 'master'; kind: 'schools' | 'staff' | 'categories' | 'vendors' }
  | { name: 'buildings'; schoolId: number };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  let m: RegExpMatchArray | null;
  if (path === '/new') return { name: 'new' };
  if (path === '/settings') return { name: 'settings' };
  if (path === '/export') return { name: 'export' };
  if (path === '/settings/backup') return { name: 'backup' };
  if ((m = path.match(/^\/settings\/(schools|staff|categories|vendors)$/)))
    return { name: 'master', kind: m[1] as 'schools' | 'staff' | 'categories' | 'vendors' };
  if ((m = path.match(/^\/settings\/schools\/(\d+)$/))) return { name: 'buildings', schoolId: Number(m[1]) };
  if ((m = path.match(/^\/r\/(\d+)\/edit$/))) return { name: 'edit', id: Number(m[1]) };
  if ((m = path.match(/^\/r\/(\d+)$/))) return { name: 'detail', id: Number(m[1]) };
  return { name: 'list' };
}

export function useRoute(): Route {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const onChange = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return parseRoute(hash);
}

export function navigate(path: string) {
  location.hash = path;
}
