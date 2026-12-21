// Who may use the app. Each user has a secret key, used by their GSI config and by their browser.
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const usersFile = fileURLToPath(new URL('../data/users.json', import.meta.url));

/** The only user until someone is added. The token is in the repository, so it is no secret. */
export const LOCAL = { key: 'dotawardtracker-local', name: 'local', accountId: null };

/** Returns null if nobody was ever added. A broken file throws, so that it never opens the app to everyone. */
export function readUsers(file = usersFile) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  return JSON.parse(text);
}

export function writeUsers(users, file = usersFile) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(users, null, 2)}\n`);
}

/** Without a user list only the local user exists, and their browser needs no key. */
export function findUser(users, key) {
  if (users === null) return !key || key === LOCAL.key ? LOCAL : null;
  return (key && users.find((user) => user.key === key)) || null;
}

/** Adds a user. Someone who is already in the list gets a new key, and the old one stops working. */
export function addUser(users, name, accountId) {
  const user = { key: randomBytes(24).toString('base64url'), name, accountId };
  return { user, users: [...(users ?? []).filter((u) => u.accountId !== accountId), user] };
}

/** The GSI config from the repository, pointed at this server with this user's key. */
export const gsiConfig = (template, baseUrl, key) =>
  template.replace(/("uri"\s+)"[^"]*"/, (_, start) => `${start}"${baseUrl}/gsi"`).replace(LOCAL.key, () => key);
