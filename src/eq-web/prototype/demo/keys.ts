/**
 * Demo-U2 (D-579): canonical form of an API path, the key of a recorded response. Same rule as tools/demo/pack.mjs: the query is sorted
 * by name (then value) and empty values are dropped, so the screens' own query order never matters.
 */
export function canonicalKey(path: string): string {
  const at = path.indexOf('?');
  if (at < 0) return path;
  const params = [...new URLSearchParams(path.slice(at + 1)).entries()].filter(([, v]) => v !== '');
  params.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const q = new URLSearchParams(params).toString();
  return q ? `${path.slice(0, at)}?${q}` : path.slice(0, at);
}

/** Path without its query, and the query values (the last value of a repeated name wins, like the server's single-value reads). */
export function splitPath(path: string): { pathname: string; params: Record<string, string> } {
  const at = path.indexOf('?');
  const params: Record<string, string> = {};
  if (at >= 0) for (const [k, v] of new URLSearchParams(path.slice(at + 1))) if (v !== '') params[k] = v;
  return { pathname: at < 0 ? path : path.slice(0, at), params };
}
