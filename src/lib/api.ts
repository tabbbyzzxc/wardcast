// The personal link carries the user's key after the #, which browsers do not send to servers.
const STORED = 'wardtracker-key';
const fromLink = new URLSearchParams(location.hash.slice(1)).get('key');
if (fromLink) {
  localStorage.setItem(STORED, fromLink);
  history.replaceState(null, '', location.pathname + location.search);
}
addEventListener('hashchange', () => location.reload()); // a link pasted into an open tab

function request(url: string, init: RequestInit = {}): Promise<Response> {
  const key = localStorage.getItem(STORED);
  const headers = { ...init.headers, ...(key && { Authorization: `Bearer ${key}` }) };
  return fetch(url, { ...init, headers });
}

async function checked(res: Response): Promise<Response> {
  if (res.ok) return res;
  const body = await res.json().catch(() => null);
  throw new Error(body?.error ?? `The server did not answer (${res.status}).`);
}

export const getJson = async <T>(url: string): Promise<T> => (await checked(await request(url))).json();

export async function postJson(url: string, body: unknown): Promise<Response> {
  return checked(
    await request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  );
}
