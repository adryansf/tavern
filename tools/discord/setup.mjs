#!/usr/bin/env node
// Configura (ou reconfigura) o servidor do Tavern no Discord.
// Uso: node tools/discord/setup.mjs [--dry-run] [--atualizar-mensagens]
//   --atualizar-mensagens  reaplica os textos de config.mjs nas mensagens fixas que o bot já postou
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AUTOMOD, CATEGORIES, NOTIFY_ROLES, SERVER, STAFF_ROLE, SUPPORTER_ROLES, SUPPORT_LINKS } from './config.mjs';
import { CHANNEL_TYPE, bits, discord, loadEnv, requireEnv } from './lib.mjs';

const DRY = process.argv.includes('--dry-run');
const UPDATE_INTROS = process.argv.includes('--atualizar-mensagens');
const env = loadEnv();
const REASON = 'Tavern: setup do servidor';

const links = { ...SUPPORT_LINKS, kofi: SUPPORT_LINKS.kofi || env.kofiUrl || '' };
// <url> evita que o Discord gere uma prévia grande para cada link.
const link = (url) => (url ? `<${url}>` : '(em breve · coming soon)');

function renderIntro(text, channelIds) {
  const list = (field) => SUPPORTER_ROLES.map((r) => `${r.emoji} **${r.name}**: ${r[field]}`).join('\n');
  return text
    .replaceAll('{KOFI_URL}', link(links.kofi))
    .replaceAll('{LIVEPIX_UNICO}', link(links.livepixUnico))
    .replaceAll('{LIVEPIX_MENSAL}', link(links.livepixMensal))
    .replaceAll('{CARGOS_APOIO_EN}', list('descriptionEn'))
    .replaceAll('{CARGOS_APOIO}', list('description'))
    .replace(/<#([a-z0-9-]+)>/g, (m, name) => (channelIds[name] ? `<#${channelIds[name]}>` : `#${name}`));
}

function validate() {
  const problems = [];
  const names = new Set();
  for (const cat of CATEGORIES) {
    for (const ch of cat.channels) {
      if (names.has(ch.name)) problems.push(`canal duplicado: ${ch.name}`);
      names.add(ch.name);
      const topicMax = ch.kind === 'forum' ? 4096 : 1024;
      if (ch.topic && ch.topic.length > topicMax) problems.push(`${ch.name}: tópico com ${ch.topic.length} > ${topicMax}`);
      if (ch.kind !== 'voice' && ch.name !== ch.name.toLowerCase()) problems.push(`${ch.name}: canal de texto deve ser minúsculo`);
      if (ch.tags && ch.tags.length > 20) problems.push(`${ch.name}: mais de 20 tags`);
      for (const t of ch.tags ?? []) if (t.name.length > 20) problems.push(`${ch.name}: tag "${t.name}" com mais de 20 caracteres`);
      if (ch.name.length > 100) problems.push(`${ch.name}: nome com mais de 100 caracteres`);
    }
  }
  for (const cat of CATEGORIES) {
    for (const ch of cat.channels) {
      if (!ch.intro) continue;
      const fake = Object.fromEntries([...names].map((n) => [n, '000000000000000000']));
      const len = renderIntro(ch.intro, fake).length;
      if (len > 2000) problems.push(`${ch.name}: mensagem inicial com ${len} > 2000 caracteres`);
      for (const [, ref] of ch.intro.matchAll(/<#([a-z0-9-]+)>/g)) {
        if (!names.has(ref)) problems.push(`${ch.name}: referência a canal inexistente #${ref}`);
      }
    }
  }
  const byName = new Map(CATEGORIES.flatMap((c) => c.channels).map((ch) => [ch.name, ch]));
  for (const key of ['systemChannel', 'rulesChannel', 'updatesChannel', 'safetyChannel']) {
    if (!byName.has(SERVER[key])) problems.push(`SERVER.${key}: canal inexistente ${SERVER[key]}`);
  }
  if (SERVER.description.length > 120) problems.push('SERVER.description com mais de 120 caracteres');
  const ws = SERVER.welcomeScreen.channels;
  if (ws.length > 5) problems.push('tela de boas-vindas com mais de 5 canais');
  for (const w of ws) {
    if (!byName.has(w.channel)) problems.push(`tela de boas-vindas: canal inexistente ${w.channel}`);
    if (w.description.length > 40) problems.push(`tela de boas-vindas: descrição de ${w.channel} com mais de 40 caracteres`);
  }
  for (const prompt of SERVER.onboarding.prompts) {
    for (const o of prompt.options) {
      for (const k of o.roles ?? []) if (!NOTIFY_ROLES.some((r) => r.key === k)) problems.push(`onboarding: cargo ${k} não existe em NOTIFY_ROLES`);
      if (o.title.length > 50) problems.push(`onboarding: título "${o.title}" com mais de 50 caracteres`);
    }
  }
  for (const rule of AUTOMOD) if (rule.message.length > 150) problems.push(`AutoMod ${rule.name}: mensagem com mais de 150 caracteres`);
  return problems;
}

function onboardingDefaults() {
  return CATEGORIES.flatMap((c) => c.channels)
    .filter((ch) => ch.kind !== 'voice' && ['public', 'readonly', 'polls'].includes(ch.access))
    .map((ch) => ch.name);
}

const problems = validate();
if (problems.length) {
  console.error('config.mjs inválido:\n- ' + problems.join('\n- '));
  process.exit(1);
}

if (DRY) {
  console.log('Cargos (de cima para baixo):');
  for (const r of [STAFF_ROLE, ...[...SUPPORTER_ROLES].reverse()]) console.log(`  ${r.name}`);
  for (const cat of CATEGORIES) {
    console.log(`\n${cat.name}`);
    for (const ch of cat.channels) {
      console.log(`  ${ch.kind === 'voice' ? '🔊' : '#'}${ch.name}  [${ch.kind}, ${ch.access}]${ch.tags ? `  tags: ${ch.tags.map((t) => t.name).join(', ')}` : ''}`);
    }
  }
  console.log(`\nServidor: "${SERVER.description}", idioma ${SERVER.preferredLocale}, notificações só de menções`);
  console.log(`Tela de boas-vindas: ${SERVER.welcomeScreen.channels.map((w) => `${w.emoji} #${w.channel}`).join(', ')}`);
  console.log(`Onboarding: ${onboardingDefaults().length} canais padrão; perguntas: ${SERVER.onboarding.prompts.map((p) => p.title).join(' | ')}`);
  console.log(`AutoMod: ${AUTOMOD.map((r) => r.name).join(', ')}`);
  const sample = CATEGORIES.flatMap((c) => c.channels).find((c) => c.name === 'como-apoiar-support-us');
  console.log('\n--- prévia de #como-apoiar ---\n' + renderIntro(sample.intro, {}));
  process.exit(0);
}

requireEnv(env);
const api = discord(env.token);
const G = env.guildId;

const me = await api('GET', '/users/@me');
const guild = await api('GET', `/guilds/${G}`);
const isCommunity = guild.features.includes('COMMUNITY');
console.log(`Servidor: ${guild.name} (${isCommunity ? 'Comunidade ativa' : 'sem Comunidade'})`);

// ---------- Cargos ----------
let roles = await api('GET', `/guilds/${G}/roles`);
const findRole = (...names) => names.map((n) => roles.find((r) => r.name === n)).find(Boolean);

async function ensureRole({ name, formerNames = [], color, permissions = [] }, hoist, mentionable = false) {
  const payload = { name, color, hoist, mentionable, permissions: bits(...permissions).toString() };
  const existing = findRole(name, ...formerNames);
  if (existing) {
    const role = await api('PATCH', `/guilds/${G}/roles/${existing.id}`, payload, REASON);
    console.log(existing.name === name ? `  = cargo ${name}` : `  ~ cargo ${existing.name} → ${name}`);
    return role;
  }
  const role = await api('POST', `/guilds/${G}/roles`, payload, REASON);
  roles.push(role);
  console.log(`  + cargo ${name}`);
  return role;
}

console.log('Cargos:');
const staffRole = await ensureRole(STAFF_ROLE, true);
const tierRoles = [];
for (const tier of SUPPORTER_ROLES) tierRoles.push(await ensureRole(tier, true));
const notifyRoles = {};
for (const r of NOTIFY_ROLES) notifyRoles[r.key] = await ensureRole(r, false, true);

// Ordem: Equipe > Apoiador Mensal > Apoiador. Se já estiverem nessa ordem, não mexe: assim cargos de outros bots
// colocados à mão acima dos apoiadores (ex.: o bot do Ko-fi, que precisa ficar acima para dar o cargo) não são
// ultrapassados. Só na primeira vez (ou se a ordem estiver errada) eles vão para logo abaixo do nosso bot.
try {
  roles = await api('GET', `/guilds/${G}/roles`);
  const ordered = [staffRole, ...[...tierRoles].reverse()];
  const pos = (role) => roles.find((r) => r.id === role.id)?.position ?? 0;
  const alreadyOrdered = ordered.every((r, i) => i === 0 || pos(ordered[i - 1]) > pos(r));
  if (!alreadyOrdered) {
    const botMember = await api('GET', `/guilds/${G}/members/${me.id}`);
    const botTop = Math.max(...roles.filter((r) => botMember.roles.includes(r.id)).map((r) => r.position));
    const positions = ordered.map((r, i) => ({ id: r.id, position: Math.max(1, botTop - 1 - i) }));
    await api('PATCH', `/guilds/${G}/roles`, positions, REASON);
    console.log('  ~ cargos reordenados');
  }
} catch (e) {
  console.warn(`  ! não consegui ordenar os cargos (arraste o cargo do bot para o topo e rode de novo): ${e.message}`);
}

// ---------- Permissões ----------
const EVERYONE = G;
const WRITE = bits('SEND_MESSAGES', 'SEND_MESSAGES_IN_THREADS', 'CREATE_PUBLIC_THREADS', 'CREATE_PRIVATE_THREADS');
const SEE = bits('VIEW_CHANNEL', 'READ_MESSAGE_HISTORY', 'CONNECT');
const PARTICIPATE = SEE | bits('SEND_MESSAGES', 'SEND_MESSAGES_IN_THREADS', 'CREATE_PUBLIC_THREADS', 'ADD_REACTIONS',
  'EMBED_LINKS', 'ATTACH_FILES', 'SPEAK');
const BOT = PARTICIPATE | bits('MANAGE_MESSAGES', 'MANAGE_THREADS');

const ow = (id, type, allow = 0n, deny = 0n) => ({ id, type, allow: allow.toString(), deny: deny.toString() });

function overwrites(access) {
  const staff = ow(staffRole.id, 0, PARTICIPATE);
  const bot = ow(me.id, 1, BOT);
  switch (access) {
    case 'public': return [];
    case 'readonly': return [ow(EVERYONE, 0, 0n, WRITE), staff, bot];
    case 'polls': return [ow(EVERYONE, 0, 0n, WRITE), ow(staffRole.id, 0, PARTICIPATE | bits('SEND_POLLS')), bot];
    case 'supporters': return [ow(EVERYONE, 0, 0n, SEE), ...tierRoles.map((r) => ow(r.id, 0, PARTICIPATE)), staff, bot];
    case 'staff': return [ow(EVERYONE, 0, 0n, SEE), staff, bot];
    default: throw new Error(`access desconhecido: ${access}`);
  }
}

// ---------- Canais ----------
let channels = await api('GET', `/guilds/${G}/channels`);
const textLike = new Set([CHANNEL_TYPE.text, CHANNEL_TYPE.announcement, CHANNEL_TYPE.forum]);
const findChannel = (name, kind) => channels.find((c) => c.name === name && (
  kind === 'category' ? c.type === CHANNEL_TYPE.category
    : kind === 'voice' ? c.type === CHANNEL_TYPE.voice
      : textLike.has(c.type)));

function mergeTags(existing = [], wanted = []) {
  return wanted.map((t) => {
    const prev = existing.find((e) => e.name === t.name);
    return { ...(prev ? { id: prev.id } : {}), name: t.name, emoji_name: t.emoji ?? null, moderated: !!t.moderated };
  });
}

function channelPayload(ch, type, parentId, position, existing) {
  const p = { name: ch.name, parent_id: parentId, position, permission_overwrites: overwrites(ch.access) };
  if (type !== CHANNEL_TYPE.voice) p.topic = ch.topic ?? null;
  if (type === CHANNEL_TYPE.forum) {
    p.available_tags = mergeTags(existing?.available_tags, ch.tags);
    if (ch.reaction) p.default_reaction_emoji = { emoji_id: null, emoji_name: ch.reaction };
  }
  return p;
}

const created = new Set();
const warnings = [];
const channelIds = {};
let catPos = 0;

for (const cat of CATEGORIES) {
  console.log(cat.name);
  const catAccess = cat.channels.every((c) => c.access === 'staff') ? 'staff' : 'public';
  const catBody = { name: cat.name, position: catPos++, permission_overwrites: overwrites(catAccess) };
  let category = findChannel(cat.name, 'category');
  category = category
    ? await api('PATCH', `/channels/${category.id}`, catBody, REASON)
    : await api('POST', `/guilds/${G}/channels`, { ...catBody, type: CHANNEL_TYPE.category }, REASON);

  let pos = 0;
  for (const ch of cat.channels) {
    let type = CHANNEL_TYPE[ch.kind];
    if (type === CHANNEL_TYPE.announcement && !isCommunity) {
      type = CHANNEL_TYPE.text;
      warnings.push(`#${ch.name} criado como texto: canais de anúncio exigem Comunidade ativa.`);
    }
    const existing = findChannel(ch.name, ch.kind);
    let result;
    if (existing) {
      const body = channelPayload(ch, type, category.id, pos, existing);
      // Converter tipo só é permitido entre texto e anúncio; nos outros casos mantém o tipo atual.
      const convertible = [0, 5].includes(existing.type) && [0, 5].includes(type);
      if (existing.type === type || convertible) {
        result = await api('PATCH', `/channels/${existing.id}`, { ...body, ...(convertible && existing.type !== type ? { type } : {}) }, REASON);
      } else {
        result = await api('PATCH', `/channels/${existing.id}`,
          channelPayload(ch, existing.type, category.id, pos, existing), REASON);
        if (type === CHANNEL_TYPE.forum) warnings.push(`#${ch.name} já existe como texto; apague-o e rode de novo para virar fórum.`);
      }
      console.log(`  = ${ch.name}`);
    } else {
      try {
        result = await api('POST', `/guilds/${G}/channels`, { ...channelPayload(ch, type, category.id, pos), type }, REASON);
      } catch (e) {
        if (type !== CHANNEL_TYPE.forum && type !== CHANNEL_TYPE.announcement) throw e;
        warnings.push(`#${ch.name} criado como texto (${ch.kind} recusado pelo Discord: ${e.data?.message ?? e.status}). Ative a Comunidade, apague o canal e rode de novo.`);
        result = await api('POST', `/guilds/${G}/channels`, { ...channelPayload(ch, CHANNEL_TYPE.text, category.id, pos), type: CHANNEL_TYPE.text }, REASON);
      }
      created.add(ch.name);
      channels.push(result);
      console.log(`  + ${ch.name}`);
    }
    channelIds[ch.name] = result.id;
    pos++;
  }
}

// ---------- Mensagens fixas ----------
// Canal novo: posta. Com --atualizar-mensagens: edita a primeira mensagem do bot no canal (ou posta, se não houver).
for (const ch of CATEGORIES.flatMap((c) => c.channels)) {
  if (!ch.intro) continue;
  const isNew = created.has(ch.name);
  if (!isNew && !UPDATE_INTROS) continue;
  const id = channelIds[ch.name];
  const body = { content: renderIntro(ch.intro, channelIds), allowed_mentions: { parse: [] } };
  let mine;
  if (!isNew) {
    const messages = await api('GET', `/channels/${id}/messages?limit=100`);
    mine = messages.filter((m) => m.author.id === me.id).at(-1); // a lista vem da mais nova para a mais antiga
  }
  if (mine) {
    await api('PATCH', `/channels/${id}/messages/${mine.id}`, body);
    console.log(`Mensagem fixa atualizada em #${ch.name}`);
  } else {
    await api('POST', `/channels/${id}/messages`, body);
    console.log(`Mensagem fixa postada em #${ch.name}`);
  }
}

// ---------- Configurações do servidor ----------
const why = (e) => e.data ? JSON.stringify(e.data) : String(e.status ?? e.message);
console.log('Servidor:');
try {
  const settings = {
    verification_level: SERVER.verificationLevel,
    default_message_notifications: SERVER.defaultNotifications,
    explicit_content_filter: SERVER.explicitContentFilter,
    system_channel_id: channelIds[SERVER.systemChannel],
    system_channel_flags: SERVER.systemChannelFlags,
  };
  if (isCommunity) {
    Object.assign(settings, {
      description: SERVER.description,
      preferred_locale: SERVER.preferredLocale,
      rules_channel_id: channelIds[SERVER.rulesChannel],
      public_updates_channel_id: channelIds[SERVER.updatesChannel],
      safety_alerts_channel_id: channelIds[SERVER.safetyChannel],
    });
  }
  if (!guild.icon && SERVER.icon) {
    const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
    settings.icon = `data:image/png;base64,${readFileSync(repoRoot + SERVER.icon).toString('base64')}`;
  }
  await api('PATCH', `/guilds/${G}`, settings, REASON);
  console.log(`  = configurações gerais${settings.icon ? ' + ícone' : ''}`);
} catch (e) {
  warnings.push(`configurações gerais não aplicadas: ${why(e)}`);
}

if (!isCommunity) {
  warnings.push('Comunidade desativada: descrição, tela de boas-vindas e onboarding foram pulados. Ative a Comunidade e rode de novo.');
} else {
  try {
    await api('PATCH', `/guilds/${G}/welcome-screen`, {
      enabled: true,
      description: SERVER.welcomeScreen.description,
      welcome_channels: SERVER.welcomeScreen.channels.map((w) => ({
        channel_id: channelIds[w.channel], description: w.description, emoji_id: null, emoji_name: w.emoji,
      })),
    }, REASON);
    console.log('  = tela de boas-vindas');
  } catch (e) {
    warnings.push(`tela de boas-vindas não aplicada: ${why(e)}`);
  }

  try {
    const current = await api('GET', `/guilds/${G}/onboarding`);
    let seq = 0n;
    const newId = () => (((BigInt(Date.now()) - 1420070400000n) << 22n) + seq++).toString();
    const prompts = SERVER.onboarding.prompts.map((p) => {
      const prev = current.prompts?.find((x) => x.title === p.title);
      return {
        id: prev?.id ?? newId(),
        type: 0,
        title: p.title,
        single_select: p.singleSelect,
        required: p.required,
        in_onboarding: true,
        options: p.options.map((o) => ({
          id: prev?.options.find((x) => x.title === o.title)?.id ?? newId(),
          title: o.title,
          description: o.description,
          emoji_id: null,
          emoji_name: o.emoji,
          emoji_animated: false,
          role_ids: (o.roles ?? []).map((k) => notifyRoles[k].id),
          channel_ids: [],
        })),
      };
    });
    await api('PUT', `/guilds/${G}/onboarding`, {
      prompts,
      default_channel_ids: onboardingDefaults().map((n) => channelIds[n]),
      enabled: true,
      mode: 0,
    }, REASON);
    console.log('  = onboarding');
  } catch (e) {
    warnings.push(`onboarding não aplicado: ${why(e)}`);
  }
}

// ---------- AutoMod ----------
// Spam (3), filtro pronto (4) e menções (5) só podem existir uma vez por servidor: se já houver uma regra desse
// tipo (ex.: criada pelo assistente da Comunidade), ela é reaproveitada e renomeada.
try {
  const rules = await api('GET', `/guilds/${G}/auto-moderation/rules`);
  const UNIQUE = new Set([3, 4, 5]);
  for (const r of AUTOMOD) {
    const actions = [
      { type: 1, metadata: { custom_message: r.message } },
      { type: 2, metadata: { channel_id: channelIds[SERVER.safetyChannel] } },
      ...(r.timeoutSeconds ? [{ type: 3, metadata: { duration_seconds: r.timeoutSeconds } }] : []),
    ];
    const body = {
      name: r.name, event_type: 1, actions, enabled: true, exempt_roles: [staffRole.id],
      ...(r.trigger_metadata ? { trigger_metadata: r.trigger_metadata } : {}),
    };
    const existing = rules.find((x) => x.name === r.name)
      ?? (UNIQUE.has(r.trigger_type) ? rules.find((x) => x.trigger_type === r.trigger_type) : undefined);
    try {
      if (existing) {
        await api('PATCH', `/guilds/${G}/auto-moderation/rules/${existing.id}`, body, REASON);
        console.log(`  = AutoMod ${r.name}`);
      } else {
        await api('POST', `/guilds/${G}/auto-moderation/rules`, { ...body, trigger_type: r.trigger_type }, REASON);
        console.log(`  + AutoMod ${r.name}`);
      }
    } catch (e) {
      warnings.push(`AutoMod "${r.name}" não aplicado: ${why(e)}`);
    }
  }
} catch (e) {
  warnings.push(`AutoMod não aplicado: ${why(e)}`);
}

for (const [key, value] of Object.entries(links)) {
  if (!value) warnings.push(`link "${key}" vazio: #como-apoiar-support-us mostra "(em breve)". Preencha SUPPORT_LINKS no config.mjs e rode com --atualizar-mensagens.`);
}
if (warnings.length) console.log('\nAvisos:\n- ' + warnings.join('\n- '));
console.log('\nPronto.');
