// Adds a user: npm run user:add -- <name> <Friend ID>
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseWhitelist, toAccountId } from '../server/lineup.js';
import { addUser, gsiConfig, readUsers, writeUsers } from '../server/users.js';

const [name, id] = process.argv.slice(2);
const [steamId] = parseWhitelist(id);
if (!/^[\w-]{1,30}$/.test(name ?? '') || !steamId) {
  console.error('Usage: npm run user:add -- <name> <Friend ID>\nThe name may have letters, digits, - and _.');
  process.exit(1);
}

const baseUrl = (process.env.PUBLIC_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const before = readUsers();
if (before?.some((u) => u.name.toLowerCase() === name.toLowerCase() && u.accountId !== toAccountId(steamId))) {
  console.error(`Someone else is already called ${name}. Pick another name.`);
  process.exit(1);
}
const { user, users } = addUser(before, name, toAccountId(steamId));

const FILE = 'gamestate_integration_wardtracker.cfg';
const template = await readFile(new URL(`../${FILE}`, import.meta.url), 'utf8');
const dir = new URL(`../data/gsi/${name}/`, import.meta.url);
await mkdir(dir, { recursive: true });
await writeFile(new URL(FILE, dir), gsiConfig(template, baseUrl, user.key));
writeUsers(users);

console.log(`Added ${name}. Both of these are personal and work like a password:

  Link:       ${baseUrl}/#key=${user.key}
  GSI config: ${fileURLToPath(new URL(FILE, dir))}
              Goes in "dota 2 beta/game/dota/cfg/gamestate_integration/". Restart Dota afterwards.
`);
if (!parseWhitelist(process.env.BOT_WHITELIST).has(steamId)) {
  console.log('They are not in BOT_WHITELIST, so the bot will not look up their enemies.');
}
if (before === null) {
  console.log('From now on everyone needs their own key. Add yourself too: the old config and the plain address no longer work.');
}
