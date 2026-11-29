#!/usr/bin/env node
// Dá ou tira o cargo de apoiador, agradece no #mural-de-apoiadores e registra em #logs-doacoes.
// Uso: node tools/discord/grant.mjs <@usuário|ID> <unico|mensal> [--remover] [--nota "texto"] [--silencioso]
//   unico        doação única: cargo Apoiador · Supporter, permanente
//   mensal       apoio mensal: cargo Apoiador Mensal · Monthly Supporter
//   --remover    tira o cargo (ex.: cancelou o mensal). Ao sair do mensal a pessoa fica com Apoiador · Supporter.
//   --nota       texto livre que vai só para o log da Equipe (ex.: "Pix R$ 20, 29/11")
//   --silencioso não posta agradecimento público
import { pathToFileURL } from 'node:url';
import { SUPPORTER_ROLES } from './config.mjs';
import { discord, loadEnv, requireEnv } from './lib.mjs';

const USAGE = 'Uso: node tools/discord/grant.mjs <@usuário|ID> <unico|mensal> [--remover] [--nota "texto"] [--silencioso]';

export function parseKind(raw) {
  const k = String(raw ?? '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  return SUPPORTER_ROLES.some((r) => r.key === k) ? k : null;
}

export function parseUserId(raw) {
  const m = String(raw).match(/^<@!?(\d{17,20})>$|^(\d{17,20})$/);
  return m ? (m[1] ?? m[2]) : null;
}

/** Quais cargos (por key) adicionar e remover. Quem sai do mensal continua reconhecido como Apoiador. */
export function planChange(kind, remove) {
  if (!remove) return { add: [kind], remove: [] };
  if (kind === 'mensal') return { add: ['unico'], remove: ['mensal'] };
  return { add: [], remove: [kind] };
}

function parseArgs(argv) {
  const args = [...argv];
  const take = (name) => {
    const i = args.indexOf(name);
    if (i === -1) return false;
    args.splice(i, 1);
    return true;
  };
  const takeValue = (name) => {
    const i = args.indexOf(name);
    if (i === -1) return undefined;
    const [, value] = args.splice(i, 2);
    return value;
  };
  const silent = take('--silencioso');
  const remove = take('--remover');
  const note = takeValue('--nota');
  const [userRaw, kindRaw] = args;
  return { userId: parseUserId(userRaw ?? ''), kind: parseKind(kindRaw), remove, silent, note };
}

async function main() {
  const { userId, kind, remove, silent, note } = parseArgs(process.argv.slice(2));
  if (!userId || !kind) {
    console.error(USAGE);
    console.error('Pegue o ID com o Modo Desenvolvedor do Discord: botão direito no usuário → Copiar ID.');
    process.exit(1);
  }

  const env = loadEnv();
  requireEnv(env);
  const api = discord(env.token);
  const G = env.guildId;

  let member;
  try {
    member = await api('GET', `/guilds/${G}/members/${userId}`);
  } catch (e) {
    if (e.status === 404) {
      console.error('Esse usuário não está no servidor. Peça para ele entrar e rode de novo.');
      process.exit(1);
    }
    throw e;
  }

  const roles = await api('GET', `/guilds/${G}/roles`);
  const channels = await api('GET', `/guilds/${G}/channels`);
  const def = (key) => SUPPORTER_ROLES.find((r) => r.key === key);
  const roleOf = (key) => {
    const r = [def(key).name, ...(def(key).formerNames ?? [])].map((n) => roles.find((x) => x.name === n)).find(Boolean);
    if (!r) throw new Error(`Cargo "${def(key).name}" não existe. Rode setup.mjs antes.`);
    return r;
  };

  const plan = planChange(kind, remove);
  const reason = `${remove ? 'Fim do apoio' : 'Apoio'} ${kind}${note ? ` (${note})` : ''}`;
  for (const key of plan.remove) {
    const role = roleOf(key);
    if (member.roles.includes(role.id)) await api('DELETE', `/guilds/${G}/members/${userId}/roles/${role.id}`, undefined, reason);
  }
  for (const key of plan.add) {
    const role = roleOf(key);
    if (!member.roles.includes(role.id)) await api('PUT', `/guilds/${G}/members/${userId}/roles/${role.id}`, undefined, reason);
  }

  const name = member.nick ?? member.user.global_name ?? member.user.username;
  const summary = [...plan.add.map((k) => `+${def(k).name}`), ...plan.remove.map((k) => `-${def(k).name}`)].join(' ');
  console.log(`${name}: ${summary}`);

  const mural = channels.find((c) => c.name === 'mural-de-apoiadores');
  if (!remove && !silent && mural) {
    const r = def(kind);
    const text = kind === 'mensal'
      ? `${r.emoji} <@${userId}> agora é **${r.name}**! Obrigado por apoiar o Tavern todo mês.\n-# Now a monthly supporter. Thank you for supporting Tavern every month!`
      : `${r.emoji} Obrigado, <@${userId}>! Seu apoio mantém o Tavern gratuito. Agora você é **${r.name}**.\n-# Thank you! Your support keeps Tavern free.`;
    await api('POST', `/channels/${mural.id}/messages`, { content: text, allowed_mentions: { users: [userId] } });
  }

  const log = channels.find((c) => c.name === 'logs-doacoes');
  if (log) {
    await api('POST', `/channels/${log.id}/messages`, {
      content: `<@${userId}> · ${summary}${note ? ` · ${note}` : ''}${silent && !remove ? ' · sem anúncio' : ''}`,
      allowed_mentions: { parse: [] },
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
