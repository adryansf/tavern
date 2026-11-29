// Estrutura do servidor do Tavern no Discord.
// O setup é idempotente: casa cargos e canais pelo nome, cria o que falta e
// reaplica permissões. Renomear um canal aqui cria um canal novo (o antigo fica). Para renomear um cargo
// sem perder quem já o tem, coloque o nome antigo em formerNames.

/**
 * Cargos de apoiador, de baixo para cima na lista de membros.
 *  - unico:  doação única. O cargo é permanente.
 *  - mensal: apoio recorrente. Fica enquanto a assinatura estiver ativa (grant.mjs --remover ao cancelar).
 */
export const SUPPORTER_ROLES = [
  { key: 'unico', name: 'Apoiador · Supporter', formerNames: ['Apoiador'], color: 0x57f287, emoji: '💚',
    description: 'fez uma doação única. O cargo é seu para sempre.',
    descriptionEn: 'made a one-time donation. The role is yours forever.' },
  { key: 'mensal', name: 'Apoiador Mensal · Monthly Supporter', formerNames: ['Apoiador Mensal'], color: 0x9b59b6, emoji: '💜',
    description: 'apoia todo mês. O cargo fica enquanto o apoio mensal estiver ativo.',
    descriptionEn: 'supports every month. The role stays while the monthly support is active.' },
];

/**
 * Páginas de apoio (públicas). Aparecem em #como-apoiar-support-us.
 * Vazio = "(em breve)". O Ko-fi também pode vir de KOFI_URL no .env.
 */
export const SUPPORT_LINKS = {
  kofi: '',
  livepixUnico: 'https://livepix.gg/adryansf/apoiador-supporter',
  livepixMensal: 'https://livepix.gg/adryansf/apoiador-mensal-monthly-supporter',
};

export const STAFF_ROLE = {
  name: 'Equipe · Staff',
  formerNames: ['Equipe'],
  color: 0xe67e22,
  // Moderação sem Administrador: expulsar, banir, castigo, gerenciar mensagens e tópicos, voz.
  permissions: ['KICK_MEMBERS', 'BAN_MEMBERS', 'VIEW_AUDIT_LOG', 'MANAGE_MESSAGES', 'MANAGE_THREADS',
    'MODERATE_MEMBERS', 'MUTE_MEMBERS', 'MOVE_MEMBERS', 'MANAGE_NICKNAMES'],
};

// Tags de idioma dos fóruns compartilhados (cada post é uma conversa separada, então os idiomas não se misturam).
const LANG_TAGS = [
  { name: 'Português', emoji: '🇧🇷' },
  { name: 'English', emoji: '🌎' },
];

/**
 * Idiomas: chats ao vivo têm uma versão em português (💬 Comunidade 🇧🇷) e outra em inglês (💬 Community 🌎).
 * Fóruns, anúncios, voz e apoiadores são compartilhados e bilíngues.
 *
 * access:
 *  - public     todo mundo vê e fala
 *  - readonly   todo mundo vê, só a Equipe (e o bot) escreve
 *  - supporters só cargos de apoiador e Equipe veem
 *  - staff      só a Equipe vê
 *  - polls      todo mundo vê e vota nas enquetes, só a Equipe escreve e cria enquetes
 * kind: text | announcement | forum | voice
 * intro: mensagem fixa do canal, postada quando o canal é criado (setup.mjs --atualizar-mensagens reaplica o
 *        texto nas mensagens já postadas). {CARGOS_APOIO}, {CARGOS_APOIO_EN}, {KOFI_URL}, {LIVEPIX_UNICO} e {LIVEPIX_MENSAL} são
 *        preenchidos pelo setup; <#nome> vira link para o canal.
 */
export const CATEGORIES = [
  {
    name: '📌 Início · Start',
    channels: [
      {
        name: 'boas-vindas-welcome', kind: 'text', access: 'readonly',
        topic: 'Comece por aqui · Start here',
        intro: `# Bem-vindo à Taverna! 🍺
O **Tavern** é um app desktop gratuito e livre (GPL-3.0) que junta seus jogos de navegador e idle num só lugar: várias contas lado a lado e automação opcional para o PokéIdle.

🇧🇷 **Português**
• Leia as <#regras-rules>
• Converse em <#geral>
• Dúvidas: <#ajuda-help> · Bugs: <#bugs>
• Peça um jogo em <#pedidos-de-jogos-game-requests> e vote nas enquetes em <#votacao-de-jogos-game-polls>
• Apoie o projeto: <#como-apoiar-support-us>
• Site: https://tavern.adryanfreitas.dev

🌎 **English**
**Tavern** is a free and open-source (GPL-3.0) desktop app that brings your browser and idle games together: multiple accounts side by side and optional automation for PokéIdle.
• Read the <#regras-rules>
• Chat in <#general>
• Questions: <#ajuda-help> · Bugs: <#bugs>
• Request a game in <#pedidos-de-jogos-game-requests> and vote in the polls at <#votacao-de-jogos-game-polls>
• Support the project: <#como-apoiar-support-us>
• Website: https://tavern.adryanfreitas.dev`,
      },
      {
        name: 'regras-rules', kind: 'text', access: 'readonly',
        topic: 'Regras do servidor · Server rules',
        intro: `# 🇧🇷 Regras
1. Respeito acima de tudo. Sem ofensas, preconceito ou assédio.
2. Sem spam, flood ou divulgação sem permissão.
3. Nada de pirataria, venda de contas, cheats de terceiros ou links maliciosos.
4. Nunca compartilhe senhas, tokens ou dados da sua conta, nem com a Equipe.
5. Use o canal e o idioma certos: português em 💬 Comunidade, inglês em 💬 Community. Nos fóruns, marque a tag do idioma.
6. A automação do Tavern é opcional e você é responsável pelo uso dela; respeite os termos de cada jogo.

# 🌎 Rules
1. Respect above all. No insults, bigotry or harassment.
2. No spam, flooding or unsolicited promotion.
3. No piracy, account selling, third-party cheats or malicious links.
4. Never share passwords, tokens or account data, not even with the staff.
5. Use the right channel and language: Portuguese in 💬 Comunidade, English in 💬 Community. In forums, pick the language tag.
6. Tavern's automation is optional and you are responsible for how you use it; follow each game's terms.

A Equipe pode remover mensagens e membros que quebrarem as regras · Staff may remove messages and members that break the rules.`,
      },
      { name: 'anuncios-announcements', kind: 'announcement', access: 'readonly', topic: 'Novidades do Tavern · Tavern news' },
      { name: 'atualizacoes-updates', kind: 'announcement', access: 'readonly', topic: 'Notas de versão · Release notes' },
    ],
  },
  {
    name: '💬 Comunidade 🇧🇷',
    channels: [
      { name: 'geral', kind: 'text', access: 'public', topic: 'Papo livre sobre o Tavern e jogos, em português.' },
      { name: 'pokeidle', kind: 'text', access: 'public', topic: 'PokéIdle: hunts, PVP, mercado e automação do Tavern.' },
      { name: 'outros-jogos', kind: 'text', access: 'public', topic: 'Jogos adicionados pelo endereço e demais jogos de navegador.' },
      { name: 'prints-e-setups', kind: 'text', access: 'public', topic: 'Mostre suas contas, capturas raras e setups.' },
      { name: 'off-topic', kind: 'text', access: 'public', topic: 'Qualquer assunto (dentro das regras).' },
    ],
  },
  {
    name: '💬 Community 🌎',
    channels: [
      { name: 'general', kind: 'text', access: 'public', topic: 'Chat about Tavern and games, in English.' },
      { name: 'pokeidle-en', kind: 'text', access: 'public', topic: "PokéIdle: hunts, PVP, market and Tavern's automation." },
      { name: 'other-games', kind: 'text', access: 'public', topic: 'Games added by URL and other browser games.' },
      { name: 'screenshots', kind: 'text', access: 'public', topic: 'Show your accounts, rare catches and setups.' },
      { name: 'off-topic-en', kind: 'text', access: 'public', topic: 'Anything else (within the rules).' },
    ],
  },
  {
    name: '🗳️ Fóruns · Forums',
    channels: [
      {
        name: 'votacao-de-jogos-game-polls', kind: 'text', access: 'polls',
        topic: `🇧🇷 A Equipe abre enquetes com os jogos mais pedidos no fórum de pedidos. Vote para decidir o próximo jogo do Tavern!
🌎 Staff opens polls with the most requested games from the requests forum. Vote to pick Tavern's next game!`,
      },
      {
        name: 'pedidos-de-jogos-game-requests', kind: 'forum', access: 'public',
        topic: `🇧🇷 Peça o próximo jogo para o Tavern ter suporte/automação.
• Um post por jogo: pesquise antes para não duplicar. Se já existe, vote com 👍.
• Título: nome do jogo. No post: link, por que você quer e o que gostaria de automatizar.
• Os mais pedidos vão para enquete em #votacao-de-jogos-game-polls. A Equipe muda a tag conforme o andamento.

🌎 Request the next game for Tavern to support/automate.
• One post per game: search first to avoid duplicates. If it exists, vote with 👍.
• Title: game name. In the post: link, why you want it and what you'd like automated.
• The most requested go to a poll in #votacao-de-jogos-game-polls. Staff updates the tag as it progresses.`,
        reaction: '👍',
        tags: [
          ...LANG_TAGS,
          { name: 'Análise · Review', emoji: '🔍', moderated: true },
          { name: 'Planejado · Planned', emoji: '📅', moderated: true },
          { name: 'Adicionado · Added', emoji: '✅', moderated: true },
          { name: 'Recusado · Declined', emoji: '❌', moderated: true },
          { name: 'Apoiador · Supporter', emoji: '💚', moderated: true },
        ],
      },
      {
        name: 'ajuda-help', kind: 'forum', access: 'public',
        topic: `🇧🇷 Um post por dúvida. Diga seu sistema (Windows/macOS/Linux) e a versão do Tavern.
🌎 One post per question. Include your OS (Windows/macOS/Linux) and Tavern version.`,
        tags: [
          ...LANG_TAGS,
          { name: 'Instalação · Install', emoji: '📦' },
          { name: 'Contas · Accounts', emoji: '🔑' },
          { name: 'Automação · Automate', emoji: '🤖' },
          { name: 'Resolvido · Solved', emoji: '✅', moderated: true },
        ],
      },
      {
        name: 'bugs', kind: 'forum', access: 'public',
        topic: `🇧🇷 Um post por bug: versão, sistema, passos para reproduzir e o que esperava. Prints ajudam. Nunca poste senhas ou tokens.
🌎 One post per bug: version, OS, steps to reproduce and what you expected. Screenshots help. Never post passwords or tokens.`,
        tags: [
          ...LANG_TAGS,
          { name: 'Reproduzido · Repro', emoji: '🐛', moderated: true },
          { name: 'Corrigido · Fixed', emoji: '✅', moderated: true },
          { name: 'Sem repro · No repro', emoji: '❔', moderated: true },
        ],
      },
      {
        name: 'sugestoes-suggestions', kind: 'forum', access: 'public',
        topic: `🇧🇷 Ideias de recursos para o app (pedidos de jogos vão no fórum de pedidos). Vote com 👍.
🌎 Feature ideas for the app (game requests go in the requests forum). Vote with 👍.`,
        reaction: '👍',
        tags: [
          ...LANG_TAGS,
          { name: 'Análise · Review', emoji: '🔍', moderated: true },
          { name: 'Planejado · Planned', emoji: '📅', moderated: true },
          { name: 'Feito · Done', emoji: '✅', moderated: true },
        ],
      },
    ],
  },
  {
    name: '💚 Apoiadores · Supporters',
    channels: [
      {
        name: 'como-apoiar-support-us', kind: 'text', access: 'readonly',
        topic: 'Como apoiar o Tavern · How to support Tavern',
        intro: `# Apoie o Tavern · Support Tavern 💚
☕ **Ko-fi** (cartão, PayPal · card, PayPal): {KOFI_URL}
💠 **LivePix** (Pix)
　• Apoio único · One-time: {LIVEPIX_UNICO}
　• Apoio mensal · Monthly: {LIVEPIX_MENSAL}

🇧🇷 O Tavern é e continuará **gratuito**, sem recurso bloqueado. O apoio paga o tempo de desenvolvimento e traz jogos novos mais rápido.
{CARGOS_APOIO}
Os dois dão: nome destacado, acesso a <#apoiadores-supporters> e à voz dos apoiadores e a tag 💚 no seu pedido em <#pedidos-de-jogos-game-requests>.
**Para receber o cargo:** ao apoiar, conecte sua conta do Discord no Ko-fi ou no LivePix e o cargo chega sozinho. Não chegou? Chame a Equipe.

🌎 Tavern is and will stay **free**, with nothing locked. Support pays for development time and brings new games faster.
{CARGOS_APOIO_EN}
Both give you: a highlighted name, access to <#apoiadores-supporters> and the supporters' voice channel, and a 💚 tag on your request in <#pedidos-de-jogos-game-requests>.
**To get the role:** when supporting, connect your Discord account on Ko-fi or LivePix and the role arrives automatically. Didn't get it? Ask the staff.`,
      },
      { name: 'mural-de-apoiadores', kind: 'text', access: 'readonly', topic: 'Obrigado a cada pessoa que apoia o Tavern! · Thank you to everyone who supports Tavern!' },
      { name: 'apoiadores-supporters', kind: 'text', access: 'supporters', topic: 'Papo dos apoiadores, prévias e bastidores · Supporters chat, previews and behind the scenes' },
    ],
  },
  {
    name: '🔊 Voz · Voice',
    channels: [
      { name: 'Taverna 🇧🇷', kind: 'voice', access: 'public' },
      { name: 'Tavern 🌎', kind: 'voice', access: 'public' },
      { name: 'Jogando · Playing', kind: 'voice', access: 'public' },
      { name: 'Apoiadores · Supporters', kind: 'voice', access: 'supporters' },
    ],
  },
  {
    name: '🔒 Equipe',
    channels: [
      { name: 'equipe', kind: 'text', access: 'staff', topic: 'Coordenação da Equipe.' },
      { name: 'logs-doacoes', kind: 'text', access: 'staff', topic: 'Registro de cargos dados por apoio (bot).' },
      { name: 'logs-moderacao', kind: 'text', access: 'staff', topic: 'Alertas do AutoMod e avisos de segurança do Discord.' },
    ],
  },
];

/** Cargos opcionais de aviso, escolhidos no onboarding. A Equipe menciona o cargo ao postar. */
export const NOTIFY_ROLES = [
  { key: 'versoes', name: '🔔 Versões · Releases', color: 0 },
  { key: 'enquetes', name: '🔔 Enquetes · Polls', color: 0 },
];

/** Configurações gerais do servidor (aplicadas pelo setup). Nomes de canal referem-se a CATEGORIES. */
export const SERVER = {
  // Aparece em convites e no Discover (até 120 caracteres).
  description: 'App gratuito para jogos de navegador e idle · Free desktop app for browser and idle games',
  preferredLocale: 'pt-BR',
  verificationLevel: 1, // e-mail verificado
  defaultNotifications: 1, // só menções: ninguém recebe notificação de cada mensagem
  explicitContentFilter: 2, // verificar mídia de todos os membros
  // Sem lembretes de configuração do Discord e sem o botão "dar oi" nas mensagens de entrada.
  systemChannelFlags: (1 << 2) | (1 << 3),
  systemChannel: 'boas-vindas-welcome',
  rulesChannel: 'regras-rules',
  updatesChannel: 'equipe', // avisos do Discord para moderadores
  safetyChannel: 'logs-moderacao',
  // Usado só se o servidor ainda não tiver ícone (caminho a partir da raiz do repositório).
  icon: 'apps/desktop/build/icons/512x512.png',

  // Tela de boas-vindas da Comunidade (até 5 canais; descrição curta, até 40 caracteres).
  welcomeScreen: {
    description: 'Jogos de navegador e idle, várias contas lado a lado · Browser & idle games, many accounts side by side',
    channels: [
      { channel: 'regras-rules', emoji: '📜', description: 'Regras · Rules' },
      { channel: 'geral', emoji: '🇧🇷', description: 'Converse em português' },
      { channel: 'general', emoji: '🌎', description: 'Chat in English' },
      { channel: 'votacao-de-jogos-game-polls', emoji: '🗳️', description: 'Vote no próximo jogo · Next game poll' },
      { channel: 'como-apoiar-support-us', emoji: '💚', description: 'Apoie o Tavern · Support Tavern' },
    ],
  },

  // Onboarding: todo canal visível para @everyone (menos voz) entra como canal padrão, nos dois idiomas.
  onboarding: {
    prompts: [
      {
        title: 'Quer receber avisos? · Want notifications?',
        singleSelect: false,
        required: false,
        options: [
          { title: 'Novas versões · New releases', description: 'Menção quando sair versão nova · Pinged on new versions', emoji: '📦', roles: ['versoes'] },
          { title: 'Enquetes de jogos · Game polls', description: 'Menção quando abrir enquete · Pinged when a poll opens', emoji: '🗳️', roles: ['enquetes'] },
        ],
      },
    ],
  },
};

/** Regras do AutoMod. A Equipe é isenta. Alertas vão para #logs-moderacao. */
export const AUTOMOD = [
  {
    name: 'Tavern · Spam',
    trigger_type: 3,
    message: 'Mensagem bloqueada como spam · Message blocked as spam',
  },
  {
    name: 'Tavern · Menções em massa',
    trigger_type: 5,
    trigger_metadata: { mention_total_limit: 5, mention_raid_protection_enabled: true },
    message: 'Menções demais numa mensagem · Too many mentions in one message',
    timeoutSeconds: 600,
  },
  {
    name: 'Tavern · Convites de outros servidores',
    trigger_type: 1,
    trigger_metadata: { regex_patterns: ['(?i)(discord(app)?\\.com/invite|discord\\.gg|dsc\\.gg)/[a-z0-9-]+'] },
    message: 'Convites para outros servidores não são permitidos · Invites to other servers are not allowed',
  },
  {
    name: 'Tavern · Tokens vazados',
    trigger_type: 1,
    // Formato de token do Discord: protege quem cola o próprio token sem querer.
    trigger_metadata: { regex_patterns: ['[A-Za-z0-9_-]{23,28}\\.[A-Za-z0-9_-]{6,7}\\.[A-Za-z0-9_-]{27,40}'] },
    message: 'Isso parece um token. Nunca compartilhe! · That looks like a token. Never share it!',
  },
  {
    name: 'Tavern · Conteúdo impróprio',
    trigger_type: 4,
    trigger_metadata: { presets: [2, 3] }, // conteúdo sexual e ofensas
    message: 'Mensagem bloqueada pelo filtro · Message blocked by the filter',
  },
];
