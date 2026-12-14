async function checked(res: Response): Promise<Response> {
  if (res.ok) return res;
  const body = await res.json().catch(() => null);
  throw new Error(body?.error ?? `The server did not answer (${res.status}).`);
}

export const getJson = async <T>(url: string): Promise<T> => (await checked(await fetch(url))).json();

export async function postJson(url: string, body: unknown): Promise<void> {
  await checked(
    await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  );
}
