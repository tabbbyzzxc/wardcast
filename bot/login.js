// Signs the bot account in once by QR code and saves its token for the server.
import { mkdir, writeFile } from 'node:fs/promises';
import qrcode from 'qrcode-terminal';
import { EAuthTokenPlatformType, LoginSession } from 'steam-session';

const session = new LoginSession(EAuthTokenPlatformType.SteamClient);
const done = new Promise((resolve, reject) => {
  session.on('authenticated', () => resolve(session.refreshToken));
  session.on('timeout', () => reject(new Error('QR code expired. Run the script again.')));
  session.on('error', reject);
});

const { qrChallengeUrl } = await session.startWithQR();
console.log('Scan with the Steam mobile app, signed in to the BOT account:');
qrcode.generate(qrChallengeUrl, { small: true });

const token = await done;
await mkdir(new URL('../data/', import.meta.url), { recursive: true });
await writeFile(new URL('../data/bot-token', import.meta.url), token); // grants access to the bot account: do not share
console.log('Saved. Start the app with "npm run dev".');
process.exit(0);
