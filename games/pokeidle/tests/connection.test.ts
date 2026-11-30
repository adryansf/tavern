import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {createRequire} from "node:module";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import { AsyncEvent, BrowserFrameConnection, ConnectionClosedError, TimeoutError, Vault, monotonic, type BrowserSessionEvents, type BrowserSessionOptions, type Dict, type VaultHeader } from "@tavern/core";
import {AccountConnection,AccountBlocked,NetworkFull,State,buildHello,friendlyReason,SIM_SLUG_MAX_LEVEL_DRIFT} from "../src/connection.ts";
import {AccountManager} from "../src/manager.ts";
import {DailyStats,Notifier} from "../src/notify.ts";
import {Store} from "../src/store.ts";
import {buildAccountConfig} from "../src/config.ts";
import {SessionStore} from "../src/session-stats.ts";

const {WebSocketServer}=createRequire(import.meta.resolve("@tavern/core"))("ws");
const settings={wsUrl:"ws://127.0.0.1",externalLoginCodes:new Set([4001]),accounts:[]};
const makeAccount=(options:Dict={})=>buildAccountConfig({id:1,nick:"Ash",token:"test-token",device_id:"dev-12345678",options});
let conn:AccountConnection,dir:string;
beforeEach(()=>{
  dir=mkdtempSync(join(tmpdir(),"idle-conn-"));SessionStore._shared=new SessionStore(join(dir,"session.json"));
  conn=new AccountConnection(makeAccount(),settings);
});
afterEach(()=>{conn._cancelDownTimer();vi.useRealTimers();vi.restoreAllMocks();SessionStore._shared=null;rmSync(dir,{recursive:true});});
it.each([
  ["auth.sessaoInvalida","invalid"],["auth.precisaLogin","invalid"],["auth.contaBanida","banned"],["auth.ipBanido","net_banned"],["auth.provedorBanido","net_banned"],["auth.contaExcluida","deleted"],["login.precisaNick","needs_nick"]
])("blocks %s", (chave,kind)=>{
  expect(()=>conn._checkErro({t:"erro",chave})).toThrow(expect.objectContaining({kind}));
});
it("preserves ban detail and distinguishes network capacity from ordinary errors",()=>{
  expect(()=>conn._checkErro({t:"erro",chave:"auth.contaBanida",motivoBan:"uso de bug"})).toThrow("uso de bug");
  expect(()=>conn._checkErro({t:"erro",chave:"login.limiteOnlineIp"})).toThrow(NetworkFull);
  for(const msg of [{t:"erro",chave:"chat.espera"},{t:"welcome"},{}]) conn._checkErro(msg);
});
it("sends hello, handles renewed credentials, and blocks errors after welcome",async()=>{
  const server=new WebSocketServer({host:"127.0.0.1",port:0});
  await new Promise<void>(r=>server.once("listening",r));
  conn.settings={...settings,wsUrl:"ws://127.0.0.1:"+server.address().port};
  let hello:Dict={};conn.onTokenRenewed=vi.fn();
  server.on("connection",(ws:any)=>ws.once("message",(raw:Buffer)=>{
    hello=JSON.parse(raw.toString());ws.send(JSON.stringify({t:"welcome",estado:{level:7}}));ws.send(JSON.stringify({t:"sessao.renovada",token:"renewed"}));
    ws.send(JSON.stringify({t:"erro",chave:"auth.contaBanida"}));
  }));
  try{
    await expect(conn._session()).rejects.toThrow(AccountBlocked);
    expect(hello).toEqual({t:"hello",nick:"Ash",token:"test-token",dispositivo:"dev-12345678",delta:1});
    expect(JSON.parse(buildHello(conn.acc)).token).toBe("renewed");expect(conn.onTokenRenewed).toHaveBeenCalledWith(1,"renewed");
  }finally{await new Promise<void>(r=>server.close(r));}
});
it("uses the browser page handshake, pauses on input, and keeps explicit actions available",async()=>{
  let events!:BrowserSessionEvents,opts!:BrowserSessionOptions;
  const session={send:vi.fn(async()=>{}),show:vi.fn(),hide:vi.fn(),close:vi.fn(async()=>{}),setBanner:vi.fn(),readLocalStorage:vi.fn(async()=>null)};
  const browser={available:()=>true,open:async(o:BrowserSessionOptions,e:BrowserSessionEvents)=>{
    opts=o;events=e;e.onSocketOpen();e.onFrameIn(JSON.stringify({t:"welcome",estado:{level:1}}));return session;
  }};
  conn=new AccountConnection(makeAccount({mode:"browser",auto_resume_minutes:1}),settings,null,null,{browser});
  const online=new AsyncEvent();conn.onOnline=()=>online.set();
  const running=conn._session();await online.wait();
  try{
    expect(opts).toMatchObject({profileId:"pokeidle:acc1",localStorage:{sessao:JSON.stringify({nick:"Ash",token:"test-token"}),"id-dispositivo":"dev-12345678"}});
    expect(session.send).not.toHaveBeenCalled();
    vi.useFakeTimers();conn.queueHunt("onix");events.onUserInput();expect(conn.pendingHunt).toBeNull();expect(conn.automationReason).toBe("user-input");
    await conn._checkAutoHunt();await conn._checkAutoPass();expect(session.send).not.toHaveBeenCalled();
    await conn.sendFrame({t:"pvp.info"});expect(session.send).toHaveBeenCalledWith('{"t":"pvp.info"}');
    await vi.advanceTimersByTimeAsync(30000);events.onUserInput();await vi.advanceTimersByTimeAsync(30000);expect(conn.automationPaused).toBe(true);
    await vi.advanceTimersByTimeAsync(30000);expect(conn.automationPaused).toBe(false);
    conn.setAutomationPaused(true);events.onUserInput();await vi.advanceTimersByTimeAsync(120000);expect(conn.automationReason).toBe("manual");
  }finally{events.onWindowClosed();await expect(running).rejects.toThrow(ConnectionClosedError);}
});
it("returns a handoff to direct mode after closing the window",async()=>{
  let events!:BrowserSessionEvents;
  conn.browser={available:()=>true,open:async(_,e)=>{events=e;e.onSocketOpen();e.onFrameIn('{"t":"welcome"}');return {show(){},hide(){},setBanner(){},async send(){},async close(){},async readLocalStorage(){return null;}};}};
  await conn.openInBrowser();expect(conn.mode).toBe("browser");
  const online=new AsyncEvent();conn.onOnline=()=>online.set();const work=conn._session();
  await online.wait();events.onWindowClosed();await expect(work).rejects.toThrow();expect(conn.mode).toBe("direct");
});
it("closes silent sessions only during an active hunt",async()=>{
  vi.useFakeTimers();const ws=new BrowserFrameConnection(),close=vi.spyOn(ws,"close");const controller=new AbortController();
  const loop=conn._frameWatchdog(ws,controller.signal);await vi.advanceTimersByTimeAsync(180000);expect(close).not.toHaveBeenCalled();
  conn.estado.huntSlug="larvitar";conn._lastFrame=monotonic()-160;await vi.advanceTimersByTimeAsync(15000);await loop;expect(close).toHaveBeenCalledWith(4000,"sem frames");
});
it("debounces short drops and reports persistent failures and recovery",async()=>{
  vi.useFakeTimers();const send=vi.spyOn(conn.notifier,"send");conn._set(State.ONLINE);
  conn._set(State.DISCONNECTED,"","erro");await vi.advanceTimersByTimeAsync(10);conn._set(State.ONLINE);await vi.advanceTimersByTimeAsync(120000);expect(send).not.toHaveBeenCalled();
  conn._set(State.DISCONNECTED,"","erro");await vi.advanceTimersByTimeAsync(120000);conn._set(State.ONLINE);
  expect(send.mock.calls.map(c=>c[1])).toEqual(["🔴 Caiu.","🟢 Voltou ao ar."]);
  send.mockClear();conn._set(State.BLOCKED,"","conta banida");expect(send.mock.calls[0][1]).toBe("🔴 Caiu.");
});
it("alerts once for initial block and uses fast retry only after uptime",()=>{
  const send=vi.spyOn(conn.notifier,"send");conn._alertState(State.BLOCKED,"Sessão inválida");conn._alertState(State.BLOCKED,"Sessão inválida");
  expect(send).toHaveBeenCalledTimes(1);expect(send.mock.calls[0][0]).toBe("Ash");
  expect(conn._reconnectDelay()).toBe(10);conn._onlineSince=monotonic()-60;expect(conn._reconnectDelay()).toBe(0);conn._onlineSince=monotonic();expect(conn._reconnectDelay()).toBe(10);
  expect(friendlyReason(new ConnectionClosedError(1012))).toBe("O jogo reiniciou o servidor.");expect(friendlyReason(new ConnectionClosedError(null))).toBe("A conexão com o jogo foi interrompida.");
  expect(friendlyReason(new TimeoutError())).not.toContain("Error");
});
it("reports rare gains once and ignores ordinary stones and boss tokens",()=>{
  const send=vi.spyOn(conn.notifier,"send");conn.itensNossos={70091:{name:"Mystery Egg P2",rare:true,category:"special",icon:"/img/egg.png"},70050:{rare:true,category:"stone"}};
  conn.estado.items={70091:5,70050:1,70000:3};conn._rareLast=conn._rareCounts();conn._checkServerRares();
  conn.estado.items={70091:6,70050:9,70000:4};conn._checkServerRares();conn._checkServerRares();conn.estado.items[70091]=3;conn._checkServerRares();
  expect(send).toHaveBeenCalledTimes(1);expect(send.mock.calls[0][1]).toContain("1× Mystery Egg P2");expect(send.mock.calls[0][4]).toMatch(/egg\.png$/);
});
it("chooses hunts by active Pokémon and trainer level, invalidating a stale simulator choice",()=>{
  conn.hunts.push(...["rattata","geodude","onix","tyranitar"].map((slug,i)=>({slug,nivel:[10,100,400,900][i],totalSpawns:10})));
  conn.estado.level=1000;conn.estado.activeId=7;conn.estado.pokemons=[{id:7,level:150}];
  const slug=()=>conn._pickBestHuntForLevel()?.slug;
  expect(slug()).toBe("geodude");conn.estado.pokemons[0].level=450;expect(slug()).toBe("onix");conn.estado.pokemons[0].level=5;expect(slug()).toBe("rattata");
  conn.estado.level=450;conn.estado.pokemons[0].level=2000;expect(slug()).toBe("onix");conn.estado.pokemons[0].level=150;
  conn.acc.autoBestHuntSlug="rattata";expect(slug()).toBe("rattata");conn.noteSimSlug("rattata");expect(slug()).toBe("rattata");
  conn.estado.pokemons[0].level+=SIM_SLUG_MAX_LEVEL_DRIFT+1;expect(slug()).toBe("geodude");conn.estado.pokemons.push({id:8,level:150});conn.estado.activeId=8;expect(slug()).toBe("geodude");
});
it.each([true,false])("records confirmed captures, deduplicates shiny alerts, and routes feature frames (%s)",async(telegramEnabled)=>{
  const {Notifier}=await import("../src/notify.ts");
  conn.notifier=new Notifier("https://discord.example/api/webhooks/1/x",{telegramEnabled,telegramToken:"test",telegramChatId:"12345"});
  conn.setAutomationPaused(true);conn.estado.huntSlug="tower";conn.hunts.push({slug:"tower",nome:"Pokémon Tower"});conn.estado.automation={autoPotion:true};
  conn.onCapture=vi.fn();const transport=new BrowserFrameConnection(),events=transport.events();
  const shiny={k:"bola",slot:3,nome:"Haunter",sucesso:true,shiny:true};
  for(const ev of [[{k:"bola",slot:1,nome:"Cubone",sucesso:false}],[{k:"bola",slot:2,nome:"Gastly",sucesso:true,level:20,ballId:1}],[shiny,shiny],
    [{k:"autoVendaDepot",ativo:true}],[{k:"marketVendido",descricao:"Rattata Nv 50",valor:900,moeda:"orb"}]]) events.onFrameIn(JSON.stringify({t:"batalha",ev}));
  events.onSocketClose(1000,"done");await expect(conn._recvLoop(transport)).rejects.toThrow(ConnectionClosedError);
  expect(conn.onCapture).toHaveBeenCalledTimes(4);
  // As capturas esperam o `capturado` com os dados completos; só o aviso do mercado já saiu.
  expect(conn.notifier._queue.getNowait().embeds[0].description).toContain("Rattata");
  expect(conn.notifier._queue.length).toBe(0);
  conn._flushCaptureNotes(); // sem ele, sai a versão simples
  expect(conn.shinies.captured).toBe(1);if(telegramEnabled){const entry=conn.notifier._queue.getNowait();expect(entry._targets).toEqual(["telegram"]);expect(JSON.stringify(entry.embeds[0])).toMatch(/Gastly.*20.*Poké Ball.*Pokémon Tower/);}
  const entry=conn.notifier._queue.getNowait();expect(entry._targets).toBeUndefined();expect(entry.embeds[0].description).toContain("shiny **Haunter**");
  expect(conn.estado.automation.autoVendaDepot).toBe(true);expect(conn.features.feed.map(f=>f.kind)).toEqual(["marketVendido","autoVenda"]);
});
it("enriches capture notifications with the Pokémon data from the `capturado` event",async()=>{
  const {Notifier}=await import("../src/notify.ts");
  conn.notifier=new Notifier("https://discord.example/api/webhooks/1/x",{telegramToken:"test",telegramChatId:"12345"});
  conn.estado.huntSlug="tower";conn.hunts.push({slug:"tower",nome:"Pokémon Tower"});
  const pokemon={id:99,nome:"Gastly",speciesId:92,level:20,nota:7.42,quality:1.35,potencia:4,poder:12345,tipos:["ghost","poison"],
    ivs:{hp:31,atk:20,def:10,spAtk:30,spDef:5,speed:25},shiny:false};
  conn._recordCaptures({t:"batalha",ev:[{k:"bola",slot:2,nome:"Gastly",sucesso:true,level:20,ballId:1,chance:0.42},{k:"capturado",pokemon,paraDepot:true}]});
  expect(conn._captureNotes).toHaveLength(0);
  const entry=conn.notifier._queue.getNowait();
  expect(entry._targets).toEqual(["telegram"]);
  const fields=Object.fromEntries(entry.embeds[0].fields.map((f:any)=>[f.name,f.value]));
  expect(fields["Nota"]).toMatch(/7,42.*\/ 10 · mítico/);
  expect(fields["IV total"]).toBe("121 / 192");
  expect(fields["IVs"]).toBe("HP 31 · Atk 20 · Def 10 · SpA 30 · SpD 5 · Spe 25");
  expect(fields["Qualidade"]).toBe("1,35");
  expect(fields["Potência"]).toBe("4 / 5");
  expect(fields["Destino"]).toBe("Depot");
  expect(fields["Pokébola"]).toBeTruthy();expect(fields["Chance"]).toBe("42%");expect(fields["Hunt"]).toBe("Pokémon Tower");
  expect(entry.embeds[0].thumbnail.url).toMatch(/\/92\.png$/);
  // A bola que chegar depois do `capturado` não gera um segundo aviso.
  conn._recordCaptures({t:"batalha",ev:[{k:"bola",slot:2,nome:"Gastly",sucesso:true,level:20}]});
  expect(conn._captureNotes).toHaveLength(0);
});
it("enters cooldown on an external login and cancels the sleeping supervisor",async()=>{
  vi.spyOn(conn,"_session").mockRejectedValue(new ConnectionClosedError(4001));
  const controller=new AbortController();const running=conn.runForever(controller.signal);
  await vi.waitFor(()=>expect(conn.state).toBe(State.PAUSED_COOLDOWN));expect(conn.lastReason).toContain("login externo");
  controller.abort();await expect(running).rejects.toMatchObject({name:"AbortError"});expect(conn._session).toHaveBeenCalledTimes(1);
});
it("clears stale wake events before waiting so cooldowns are not skipped",async()=>{
  vi.useFakeTimers();
  conn._wakeEvent.set(); // stale wake left from an earlier openInBrowser / resume
  vi.spyOn(conn,"_session").mockRejectedValue(new ConnectionClosedError(4001));
  const controller=new AbortController();
  const running=conn.runForever(controller.signal);
  await vi.advanceTimersByTimeAsync(1000);
  expect(conn.state).toBe(State.PAUSED_COOLDOWN);
  expect(conn._session).toHaveBeenCalledTimes(1); // did NOT immediately retry on stale wake!
  controller.abort();
  await expect(running).rejects.toMatchObject({name:"AbortError"});
});
it("rejects openInBrowser when paused/blocked, clears handoff on manual pause, and preserves explicit hunts during repeated input",async()=>{
  const setBanner=vi.fn();
  const browser={available:()=>true,open:async(_:BrowserSessionOptions,e:BrowserSessionEvents)=>{
    e.onSocketOpen();e.onFrameIn('{"t":"welcome"}');
    return {show(){},hide(){},setBanner,async send(){},async close(){},async readLocalStorage(){return null;}};
  }};
  conn.browser=browser;
  conn.manualPaused=true;
  await expect(conn.openInBrowser()).rejects.toThrow(/pausada/i);
  conn.manualPaused=false;conn.state=State.BLOCKED;
  await expect(conn.openInBrowser()).rejects.toThrow(/bloqueada/i);
  conn.state=State.DISCONNECTED;
  await conn.openInBrowser();
  expect(conn.mode).toBe("browser");
  // Manual pause during browser handoff resets handoff and user-input pause
  conn.setAutomationPaused(true,"user-input");
  await conn.setManualPause(true);
  expect(conn.mode).toBe("direct");
  expect(conn.automationPaused).toBe(false);
  // Repeated user input debounces timer without clearing newly queued explicit hunt or spamming setBanner
  conn.setAutomationPaused(false);
  const bws=new BrowserFrameConnection();
  bws.attach({show(){},hide(){},setBanner,async send(){},async close(){},async readLocalStorage(){return null;}});
  conn._activeWs=bws;
  setBanner.mockClear();
  conn._onUserInput();
  expect(setBanner).toHaveBeenCalledTimes(1);
  conn.queueHunt("lapras"); // explicit panel hunt after user input
  conn._onUserInput(); // second click while already paused for user-input
  expect(conn.pendingHunt).toBe("lapras");
  expect(setBanner).toHaveBeenCalledTimes(1);
  conn._activeWs=null;
});
it("gives AccountBlocked precedence over switching/manualPaused and survives transient _huntQueueLoop errors",async()=>{
  conn._switching=true;
  vi.spyOn(conn,"_session").mockRejectedValue(new AccountBlocked("banned","Conta banida"));
  const controller=new AbortController();
  const running=conn.runForever(controller.signal);
  await vi.waitFor(()=>expect(conn.state).toBe(State.BLOCKED));
  expect(conn.block).toEqual({kind:"banned",detail:"Conta banida"});
  controller.abort();
  await expect(running).rejects.toMatchObject({name:"AbortError"});
  // _huntQueueLoop survives transient _checkFarmPause errors
  vi.useFakeTimers();
  conn.farmPaused=true;
  const checkFarm=vi.spyOn(conn,"_checkFarmPause").mockRejectedValueOnce(new Error("transient")).mockResolvedValue(undefined);
  const qCtrl=new AbortController();
  const loop=conn._huntQueueLoop(qCtrl.signal);
  await vi.advanceTimersByTimeAsync(600);
  expect(checkFarm.mock.calls.length).toBeGreaterThanOrEqual(2);
  qCtrl.abort();
  await expect(loop).rejects.toMatchObject({name:"AbortError"});
});
it("cleans up vault unlock listener when AccountManager stops while locked and drops stale renewed tokens on remove",async()=>{
  let header:VaultHeader|null=null;
  const vault=new Vault({loadHeader:()=>header,saveHeader:(h)=>(header=h)});
  await vault.initialize("senha-forte-123");
  const store=new Store(":memory:",vault);
  const mgr=new AccountManager(store,new Notifier(""),new DailyStats({path:join(dir,"daily.json")}),{browser:null});
  try{
    const id=store.addAccount({nick:"Ash",token:"tok_aaaaaaaaaaaaaaaaaaaa",device_id:"dev-12345678",enabled:false});
    const ctrl=new AbortController();
    const runP=mgr.run(ctrl.signal);
    await new Promise(r=>setTimeout(r,20));
    vault.lock();
    mgr._onTokenRenewed(id,"renewed_tok");
    expect(vault.listeners.size).toBe(1);
    ctrl.abort();
    await expect(runP).rejects.toMatchObject({name:"AbortError"});
    expect(vault.listeners.size).toBe(0);
    // Re-register while locked, then unlock flushes token and removes listener
    mgr._onTokenRenewed(id,"renewed_2");
    await vault.unlock("senha-forte-123");
    expect(store.getAccount(id)?.token).toBe("renewed_2");
    expect(vault.listeners.size).toBe(0);
    // Re-register while locked, then remove/update clears stale _renewed
    vault.lock();
    mgr._onTokenRenewed(id,"stale_tok");
    expect(mgr._renewed.has(id)).toBe(true);
    await vault.unlock("senha-forte-123");
    expect(mgr._renewed.size).toBe(0);
  }finally{store._db.close();}
});
it("survives setAutomation(autoVoltarHunt) failure on reconnect and clears _savedAutoVoltarHunt",async()=>{
  let events!:BrowserSessionEvents;
  conn.browser={available:()=>true,open:async(_,e)=>{
    events=e;e.onSocketOpen();e.onFrameIn('{"t":"welcome","estado":{"level":5}}');
    return {show(){},hide(){},setBanner(){},async send(){throw new Error("ws fail");},async close(){},async readLocalStorage(){return null;}};
  }};
  conn._handoff=true;
  conn._savedAutoVoltarHunt=true;
  const online=new AsyncEvent();conn.onOnline=()=>online.set();
  const running=conn._session();
  await online.wait();
  expect(conn._savedAutoVoltarHunt).toBeNull();
  events.onWindowClosed();
  await expect(running).rejects.toThrow(ConnectionClosedError);
});
it("pausa pelo painel durante a conexão: a sessão não entra no jogo quando o connect termina",async()=>{
  let finishOpen!:()=>void;
  const session={send:vi.fn(async()=>{}),show:vi.fn(),hide:vi.fn(),close:vi.fn(async()=>{}),setBanner:vi.fn(),readLocalStorage:vi.fn(async()=>null)};
  const browser={available:()=>true,open:async(_o:BrowserSessionOptions,e:BrowserSessionEvents)=>{
    await new Promise<void>((r)=>{finishOpen=r;}); // a página ainda está carregando
    e.onSocketOpen();e.onFrameIn(JSON.stringify({t:"welcome",estado:{level:1}}));return session;
  }};
  conn=new AccountConnection(makeAccount({mode:"browser"}),settings,null,null,{browser});
  const online=vi.fn();conn.onOnline=online;
  const running=conn._session();
  await new Promise((r)=>setTimeout(r,0));
  await conn.setManualPause(true);
  expect(conn.state).toBe(State.PAUSED_MANUAL);
  finishOpen();
  await running;
  expect(online).not.toHaveBeenCalled();
  expect(conn.state).toBe(State.PAUSED_MANUAL);
  expect(session.close).toHaveBeenCalled();
});
