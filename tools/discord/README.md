# Servidor do Tavern no Discord

Scripts sem dependências (Node 24, só `fetch`) que montam o servidor e dão os cargos de apoiador.

- `config.mjs`: cargos, categorias, canais, permissões, tags dos fóruns e mensagens fixas. Edite aqui.
- `setup.mjs`: aplica o `config.mjs` num servidor. Pode rodar quantas vezes quiser: cria o que falta e reaplica
  permissões e tópicos do que já existe. As mensagens fixas (boas-vindas, regras, como apoiar) são postadas quando o
  canal é criado; depois de mudar o texto ou os links, rode com `--atualizar-mensagens` para editá-las no lugar.
- `grant.mjs`: dá ou tira o cargo de apoiador na mão, para o que as integrações do Ko-fi e do LivePix não cobrem
  (apoios antigos, quem não conectou o Discord, correções). Agradece no `#mural-de-apoiadores` e registra
  em `#logs-doacoes`, que só a Equipe vê.

## O que é criado

O servidor é bilíngue (português e inglês). Os chats ao vivo têm uma versão em cada idioma. Os fóruns são
compartilhados: cada post é uma conversa separada com a tag 🇧🇷 *Português* ou 🌎 *English*, e os votos dos pedidos de
jogos não se dividem entre dois fóruns. Anúncios, regras e mensagens fixas são escritos nos dois idiomas.

| Categoria | Canais |
|---|---|
| 📌 Início · Start | `#boas-vindas-welcome`, `#regras-rules`, `#anuncios-announcements`, `#atualizacoes-updates` (só a Equipe escreve) |
| 💬 Comunidade 🇧🇷 | `#geral`, `#pokeidle`, `#outros-jogos`, `#prints-e-setups`, `#off-topic` |
| 💬 Community 🌎 | `#general`, `#pokeidle-en`, `#other-games`, `#screenshots`, `#off-topic-en` |
| 🗳️ Fóruns · Forums | `#votacao-de-jogos-game-polls` (enquetes da Equipe), `#pedidos-de-jogos-game-requests` (um post por jogo), `#ajuda-help`, `#bugs`, `#sugestoes-suggestions` |
| 💚 Apoiadores · Supporters | `#como-apoiar-support-us`, `#mural-de-apoiadores`, `#apoiadores-supporters` (só apoiadores) |
| 🔊 Voz · Voice | Taverna 🇧🇷, Tavern 🌎, Jogando · Playing, Apoiadores · Supporters (só apoiadores) |
| 🔒 Equipe | `#equipe`, `#logs-doacoes`, `#logs-moderacao` (só a Equipe) |

Cargos, de cima para baixo, também bilíngues: **Equipe · Staff** (moderação, sem Administrador), **Apoiador Mensal ·
Monthly Supporter** (apoio recorrente, enquanto estiver ativo) e **Apoiador · Supporter** (doação única, permanente).
Nomes e cores ficam em `SUPPORTER_ROLES` e `STAFF_ROLE`. Para renomear um cargo sem perder quem já o tem, coloque o
nome antigo em `formerNames`: o setup renomeia o cargo existente em vez de criar outro.

`node tools/discord/setup.mjs --dry-run` mostra tudo isso sem token.

## Primeira vez

1. **Crie o servidor** no Discord: `+` → Criar o meu → Para mim e meus amigos. (Bots não podem mais criar servidores
   pela API, então esse passo é manual.)
2. **Ative a Comunidade**: Configurações do servidor → Ativar Comunidade. Sem ela, `#anuncios` e `#atualizacoes`
   viram canais de texto comuns e os fóruns podem ser recusados (o script cai para texto e avisa).
3. **Crie o bot**: <https://discord.com/developers/applications> → New Application → Bot → Reset Token (guarde o
   token). Não precisa de nenhum intent privilegiado.
4. **Convide o bot** com Administrador, trocando `APP_ID` pelo Application ID:
   `https://discord.com/oauth2/authorize?client_id=APP_ID&scope=bot&permissions=8`
5. Em Configurações do servidor → Cargos, **arraste o cargo do bot para o topo**. Ele só consegue gerenciar cargos
   abaixo dele.
6. Configure e rode:

   ```sh
   cp tools/discord/.env.example tools/discord/.env   # preencha o token e o ID do servidor
   node tools/discord/setup.mjs
   ```

7. Opcional: depois do setup, troque o Administrador do bot por **Gerenciar cargos** (o suficiente para o
   `grant.mjs`; ele já tem permissão para escrever no mural e no log). Para rodar o `setup.mjs` de novo, devolva o
   Administrador.
8. Dê a você o cargo **Equipe · Staff** e apague o que sobrou do modelo do Discord: as categorias "Canais de texto" e
   "Canais de voz" e o canal de voz "Geral". O `#geral` padrão é reaproveitado e movido para 💬 Comunidade 🇧🇷.

## Dar e tirar o cargo de apoiador

Ligue o Modo Desenvolvedor (Configurações → Avançado) para copiar IDs.

```sh
node tools/discord/grant.mjs 123456789012345678 unico                       # doação única
node tools/discord/grant.mjs 123456789012345678 mensal --nota "Pix R$ 20"   # começou o apoio mensal
node tools/discord/grant.mjs 123456789012345678 mensal --remover            # cancelou o mensal
node tools/discord/grant.mjs 123456789012345678 unico --silencioso          # sem agradecimento público
```

- **unico** dá **Apoiador · Supporter**, que é permanente.
- **mensal** dá **Apoiador Mensal · Monthly Supporter**. Quando a assinatura acabar, rode com `--remover`: a pessoa
  perde o Mensal e fica com **Apoiador · Supporter**, como reconhecimento pelo apoio que já deu.
- `unico --remover` tira o **Apoiador · Supporter** (estorno ou engano).

O agradecimento público só sai quando alguém ganha cargo. A `--nota` (valor, forma de pagamento) só aparece em
`#logs-doacoes`, que só a Equipe vê.

## Pedidos e enquetes de jogos

1. Quem quer um jogo abre um post em `#pedidos-de-jogos-game-requests` e marca o idioma. Outros membros reagem com 👍
   para mostrar interesse.
2. De tempos em tempos, a Equipe abre uma **enquete nativa do Discord** em `#votacao-de-jogos-game-polls` com os mais
   pedidos (até 10 opções, até 32 dias aberta) e menciona o cargo **🔔 Enquetes · Polls**.
3. Conforme o andamento, a Equipe muda a tag do post: *Análise · Review*, *Planejado · Planned*, *Adicionado · Added*
   ou *Recusado · Declined*.

No canal de enquetes só a Equipe escreve e cria enquetes; todo mundo vota. O Discord só ordena fóruns por atividade
ou data, não por reações, por isso a decisão fica com a enquete.

## Configurações do servidor

O `setup.mjs` também aplica o que está em `SERVER`, `NOTIFY_ROLES` e `AUTOMOD` no `config.mjs`:

- **Geral:** descrição (aparece nos convites), idioma pt-BR, verificação por e-mail, notificações padrão só de
  menções, filtro de mídia explícita, `#regras-rules` como canal de regras, avisos do Discord em `#equipe` e alertas
  de segurança em `#logs-moderacao`. Usa o ícone do app como ícone do servidor, só se ainda não houver um.
- **Tela de boas-vindas:** atalhos para regras, `#geral`, `#general`, enquetes e como apoiar.
- **Onboarding:** todos os canais públicos (nos dois idiomas) entram como padrão, e uma pergunta opcional oferece os
  cargos de aviso **🔔 Versões · Releases** e **🔔 Enquetes · Polls**. Como as notificações padrão são só de menções,
  é assim que quem quer ser avisado recebe os anúncios.
- **AutoMod** (a Equipe é isenta, alertas em `#logs-moderacao`): spam, mais de 5 menções numa mensagem (castigo de
  10 min), convites de outros servidores, tokens do Discord colados sem querer e o filtro pronto de conteúdo sexual e
  ofensas. Se o servidor já tiver uma regra de spam, menções ou filtro pronto (o Discord só permite uma de cada), ela
  é reaproveitada.

Descrição, tela de boas-vindas e onboarding exigem a Comunidade ativa. Para mudar qualquer coisa, edite o `config.mjs`
e rode o setup de novo. O que for mudado à mão no Discord é sobrescrito na próxima execução.

## Ko-fi e LivePix

Os dois têm integração com o Discord que dá os cargos sozinha. Quem apoia conecta a conta do Discord na plataforma.

- Configure nas duas: apoio avulso → **Apoiador · Supporter**; apoio mensal → **Apoiador Mensal · Monthly
  Supporter**.
- Em Configurações do servidor → Cargos, deixe o **cargo do bot de cada plataforma acima dos cargos de apoiador**.
  Sem isso o bot não consegue dar o cargo. O `setup.mjs` não desfaz essa ordem quando roda de novo.
- No Ko-fi, o cargo do apoio avulso não expira, e o do mensal sai quando a assinatura acaba. Diferente do
  `grant.mjs --remover`, quem cancela o mensal não ganha o Apoiador; dê na mão se quiser.
- Os links ficam em `SUPPORT_LINKS` no `config.mjs` (o LivePix tem uma página para apoio único e outra para o
  mensal) e aparecem em `#como-apoiar-support-us`. Depois de mudar, rode `setup.mjs --atualizar-mensagens`.
