import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const API = 'https://discord.com/api/v10';

export const P = {
  CREATE_INSTANT_INVITE: 1n << 0n,
  KICK_MEMBERS: 1n << 1n,
  BAN_MEMBERS: 1n << 2n,
  MANAGE_CHANNELS: 1n << 4n,
  ADD_REACTIONS: 1n << 6n,
  VIEW_AUDIT_LOG: 1n << 7n,
  VIEW_CHANNEL: 1n << 10n,
  SEND_MESSAGES: 1n << 11n,
  MANAGE_MESSAGES: 1n << 13n,
  EMBED_LINKS: 1n << 14n,
  ATTACH_FILES: 1n << 15n,
  READ_MESSAGE_HISTORY: 1n << 16n,
  CONNECT: 1n << 20n,
  SPEAK: 1n << 21n,
  MUTE_MEMBERS: 1n << 22n,
  MOVE_MEMBERS: 1n << 24n,
  MANAGE_NICKNAMES: 1n << 27n,
  MANAGE_ROLES: 1n << 28n,
  MANAGE_THREADS: 1n << 34n,
  CREATE_PUBLIC_THREADS: 1n << 35n,
  CREATE_PRIVATE_THREADS: 1n << 36n,
  SEND_MESSAGES_IN_THREADS: 1n << 38n,
  MODERATE_MEMBERS: 1n << 40n,
  SEND_POLLS: 1n << 49n,
};

export const bits = (...names) => names.reduce((acc, n) => {
  if (!(n in P)) throw new Error(`Permissão desconhecida: ${n}`);
  return acc | P[n];
}, 0n);

export function loadEnv() {
  const here = dirname(fileURLToPath(import.meta.url));
  const file = join(here, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
  const token = process.env.DISCORD_BOT_TOKEN;
  const guildId = process.env.DISCORD_GUILD_ID;
  return { token, guildId, kofiUrl: process.env.KOFI_URL };
}

export function requireEnv({ token, guildId }) {
  const missing = [!token && 'DISCORD_BOT_TOKEN', !guildId && 'DISCORD_GUILD_ID'].filter(Boolean);
  if (missing.length) {
    console.error(`Faltando: ${missing.join(', ')}. Copie tools/discord/.env.example para tools/discord/.env e preencha.`);
    process.exit(1);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function discord(token) {
  return async function api(method, path, body, reason) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const res = await fetch(API + path, {
        method,
        headers: {
          Authorization: `Bot ${token}`,
          'Content-Type': 'application/json',
          'User-Agent': 'DiscordBot (tavern-discord-tools, 1.0)',
          ...(reason ? { 'X-Audit-Log-Reason': encodeURIComponent(reason) } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (res.status === 429) {
        const data = await res.json().catch(() => ({}));
        await sleep(Math.ceil((data.retry_after ?? 1) * 1000) + 100);
        continue;
      }
      if (!res.ok) {
        const text = await res.text();
        const err = new Error(`${method} ${path} → ${res.status} ${text}`);
        err.status = res.status;
        try { err.data = JSON.parse(text); } catch { /* corpo não-JSON */ }
        throw err;
      }
      return res.status === 204 ? null : res.json();
    }
    throw new Error(`${method} ${path}: limite de requisições excedido várias vezes`);
  };
}

export const CHANNEL_TYPE = { text: 0, voice: 2, category: 4, announcement: 5, forum: 15 };
