import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {now,plainBox} from "@tavern/core";
import {Store} from "../src/store.ts";
import {Notifier} from "../src/notify.ts";
import {AccountConnection} from "../src/connection.ts";
import {buildAccountConfig} from "../src/config.ts";
import type {AccountManager} from "../src/manager.ts";
import {MarketService,threshold,pickCandidates,planQty,ruleAccountIds,sellPremium,todayKey} from "../src/market-service.ts";
import {gameDayKey} from "../src/market-stats.ts";

let svc:MarketService,store:Store,conn:AccountConnection;
const listing={id:31,vendedor:"Outro",qtd:50,preco:80,estado:"aberto",compravelEm:0,tipo:"item",moeda:"gold"};
const spec={target:"item",item_id:23,moeda:"gold",max_price:100,account_ids:[1],budget_daily:1000};
const makeConn=(index:number,nick:string)=>{
  const c=new AccountConnection(buildAccountConfig({id:index,nick,token:"test",device_id:"dev-12345678"}),{wsUrl:"ws://localhost",accounts:[],externalLoginCodes:new Set([4001])});
  c.estado.gold=10000;c.market.bind({async send(){}});
  c.mercadoCfg.catalogo=[{id:23,nome:"Cocoon Stone",categoria:"stone"}];return c;
};
let accounts:AccountConnection[];
beforeEach(()=>{
  store=new Store(":memory:",plainBox);conn=makeConn(1,"Ash");accounts=[conn];
  svc=new MarketService({connections:()=>accounts,get:(i:number)=>accounts.find(c=>c.acc.index===i)??null} as AccountManager,store,new Notifier(""));
  svc._collectAt=Infinity;
  vi.spyOn(conn.market,"itens").mockResolvedValue({resumo:{"23":{anuncios:1,unidades:50,minGold:80,minOrb:2}},medias:{"23":{orb:{media:40,unidades:9},gold:{media:100,unidades:3}}}});
  vi.spyOn(conn.market,"item").mockResolvedValue({linhas:[listing]});
  vi.spyOn(conn.market,"comprar").mockImplementation(async(_id,q,p)=>({status:"comprado",total:q*p}));
});
afterEach(async()=>{await svc._group.cancelAll();for(const k of Object.keys(svc._wins)) svc._flushWin(k);store._db.close();vi.restoreAllMocks();});
async function tick(){await svc.tick();await Promise.all([...svc._tasks]);}

it("uses the lower usable ceiling and filters unavailable listings",()=>{
  expect([threshold({max_price:100},null),threshold({below_avg_pct:20},1000),threshold({max_price:700,below_avg_pct:20},1000),threshold({below_avg_pct:20},null)]).toEqual([100,800,700,0]);
  expect(pickCandidates([{...listing,id:1,vendedor:"Eu"},{...listing,id:2,preco:40},{...listing,id:3,estado:"vendido"},{...listing,id:4,preco:200},{...listing,id:5},{...listing,id:6,comprador:"x"}],100,"eu",{5:now()+60}).map(a=>a.id)).toEqual([2]);
});
it("caps quantity by stock, account balance, rule, and remaining budget",()=>{
  const a={...listing,preco:100};
  expect([planQty(a,{},10000,10000),planQty(a,{qty_max:5},10000,10000),planQty(a,{},250,10000),planQty(a,{},10000,399),planQty({...a,tipo:"pokemon"},{},10000,10000),planQty(a,{},50,10000)]).toEqual([50,5,2,3,1,0]);
  expect(ruleAccountIds({account_ids:[1,2,2]})).toEqual([1,2]);expect(ruleAccountIds({})).toEqual([]);
});
it("requires the master switch and a payable unit",async()=>{
  store.addRule("snipe",{...spec,budget_daily:50});await tick();expect(conn.market.comprar).not.toHaveBeenCalled();
  svc._lastCheck={};store.setSetting("sniper_enabled","1");await tick();expect(conn.market.comprar).not.toHaveBeenCalled();
});
it("records spend and releases reservations after a partial fill",async()=>{
  const rid=store.addRule("snipe",{...spec,qty_max:3});store.setSetting("sniper_enabled","1");
  vi.mocked(conn.market.comprar).mockResolvedValueOnce({status:"indisponivel",restam:1});
  await tick();expect(vi.mocked(conn.market.comprar).mock.calls.map(c=>c[1])).toEqual([3,1]);
  expect(store.accountSpent(rid,1,svc._today())).toBe(80);expect(store.ruleSpent(rid,svc._today())).toBe(80);
  expect([...svc._inflight]).toEqual([]);expect(Object.values(svc._reserved)).toEqual([0]);expect(store.marketLog()[0].status).toBe("comprado");
});
it("limits uncapped rules to the balance and excludes own or expensive offers",async()=>{
  conn.estado.gold=400;store.addRule("snipe",{...spec,budget_daily:0});store.setSetting("sniper_enabled","1");
  vi.mocked(conn.market.item).mockResolvedValue({linhas:[listing,{...listing,id:10,vendedor:"Ash"},{...listing,id:11,preco:101}]});
  await tick();expect(conn.market.comprar).toHaveBeenCalledExactlyOnceWith(31,5,80,"gold");
});
it("lets all configured sniper accounts compete in the same listing raffle without double-entering per account",async()=>{
  const second=makeConn(2,"Misty");accounts.push(second);
  const buy2=vi.spyOn(second.market,"comprar").mockImplementation(async(_id,q,p)=>({status:"comprado",total:q*p}));
  const rid=store.addRule("snipe",{...spec,account_ids:[1,2]});store.setSetting("sniper_enabled","1");
  const send=vi.spyOn(svc.notifier,"send");
  await tick();
  expect(conn.market.comprar).toHaveBeenCalledExactlyOnceWith(31,12,80,"gold");
  expect(buy2).toHaveBeenCalledExactlyOnceWith(31,12,80,"gold");
  expect(store.accountSpent(rid,1,svc._today())).toBe(12*80);
  expect(store.accountSpent(rid,2,svc._today())).toBe(12*80);
  expect(store.ruleSpent(rid,svc._today())).toBe(2*12*80);
  // Batched win notification groups both accounts together
  for(const k of Object.keys(svc._wins)) svc._flushWin(k);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toContain("2 contas");
});
it("prevents the same account from double-entering an inflight listing while allowing another account",async()=>{
  const second=makeConn(2,"Misty");accounts.push(second);
  vi.spyOn(second.market,"comprar").mockResolvedValue({status:"comprado",total:80});
  const rid=store.addRule("snipe",{...spec,account_ids:[1,2]});store.setSetting("sniper_enabled","1");
  const rule=store.getRule(rid)!;
  const future={...listing,compravelEm:conn.market.serverNowMs()+90000};
  svc._maybeSnipe(rule,conn,future);
  svc._maybeSnipe(rule,conn,future);
  svc._maybeSnipe(rule,second,future);
  expect([...svc._inflight]).toEqual(["31:1","31:2"]);
  expect(svc._tasks.size).toBe(2);
  await svc._group.cancelAll();
});
it("handles fractional max_price, bad salesSeries rows, same-ms force refresh, and numeric PT_NAMES ids",async()=>{
  expect(threshold({max_price:0.5,below_avg_pct:20},1000)).toBe(800);
  vi.spyOn(conn.market,"historico").mockResolvedValueOnce({linhas:[
    {em:1700000000000,bruto:100,qtd:2},
    {em:1700000000000,qtd:1}, // missing bruto
    {em:1700000000000,bruto:"lixo",qtd:1},
    null,
  ]}).mockResolvedValue({linhas:[]});
  const series=await svc.salesSeries(23,"gold",2);
  expect(series).toEqual([{day:gameDayKey(1700000000),avg:50,units:2,sales:1}]);
  // force=true refreshes even when called within the exact same millisecond
  const nowSpy=vi.spyOn(Date,"now").mockReturnValue(1700000000000);
  try{
    await svc.refreshItens(8);
    await svc.refreshItens(0);
    expect(conn.market.itens).toHaveBeenCalledTimes(2);
  }finally{nowSpy.mockRestore();}
  expect(svc._idsByName()["fragmento de chave"]).toBe(70011);
});
it("drops queued purchases immediately on pause and releases their budget",async()=>{
  store.addRule("snipe",spec);store.setSetting("sniper_enabled","1");
  vi.mocked(conn.market.item).mockResolvedValue({linhas:[{...listing,compravelEm:conn.market.serverNowMs()+90000}]});
  await svc._evalRule(store.listRules()[0],true);expect(svc._inflight.size).toBe(1);
  conn.setAutomationPaused(true);conn.setAutomationPaused(false);await Promise.all([...svc._tasks]);
  expect(conn.market.comprar).not.toHaveBeenCalled();expect(svc._inflight.size).toBe(0);expect(Object.values(svc._reserved)).toEqual([0]);
});
it("alerts once per listing and snapshots price history",async()=>{
  const send=vi.spyOn(svc.notifier,"send");store.addRule("alert",spec);await tick();svc._lastCheck={};await tick();
  expect(send).toHaveBeenCalledTimes(1);expect(store.priceHistory(23,0)).toMatchObject([{minGold:80,minOrb:2,units:50}]);
});
it("shows wallet fields without returning deposit or withdrawal addresses",async()=>{
  vi.spyOn(conn.market,"orbsPainel").mockResolvedValue({saldo:500,precos:{saque:.01,minimo:100},endereco:"secret",saques:[{orbs:50,status:"ok",endereco:"secret"}],extrato:[{motivo:"venda",delta:50}]});
  const w=await svc.wallet();expect(w).toMatchObject({balance:500,prices:{saque:.01},withdrawals:[{status:"ok"}],ledger:[{delta:50}]});expect(JSON.stringify(w)).not.toContain("secret");
});
it("values items by averages and caches median shiny sales and gem price",async()=>{
  vi.spyOn(conn.inventory,"pokemons").mockReturnValue([{id:7,nome:"Pikachu",shiny:true},{id:8,nome:"Pikachu",shiny:true},{id:9,nome:"Rattata"}]);
  const history=vi.spyOn(conn.market,"historico").mockResolvedValue({linhas:[100,300,200].map(bruto=>({bruto,moeda:"orb"}))});
  vi.spyOn(conn.market,"orbsPainel").mockResolvedValue({precos:{saque:.01}});
  const v=await svc.valuation();await svc.valuation();expect(v).toMatchObject({items:{23:{gems:40,sold:9}},shinies:[{gems:200},{gems:200}],pending:0,usdPerGem:.01});expect(history).toHaveBeenCalledTimes(1);
});
it("resolves history icons and filters premiums by volume and floor",()=>{
  conn.itensNossos={70013:{name:"Bicycle Fragment",icon:"items/bike_frag.png"}};
  expect(svc.iconByName("1× Bicycle Fragment")).toBe("https://pokeidle.io/assets/items/bike_frag.png");expect(svc.iconByName("13× Cocoon Stone")).toBeTruthy();expect(svc.iconByName("Item que não existe")).toBeNull();
  expect(sellPremium(398,217,6975,.3)).toBeCloseTo(398/217-1);
  for(const [floor,avg,sold] of [[250,217,6975],[2,217,6975],[400,217,1],[null,217,50],[400,null,50]])expect(sellPremium(floor,avg,sold,.3)).toBeNull();
});

it("todayKey vira o dia no fuso do relatório, não em UTC", () => {
  // 2026-01-02 01:30 UTC = 2026-01-01 22:30 em São Paulo (UTC-3)
  const t = Date.UTC(2026, 0, 2, 1, 30) / 1000;
  expect(todayKey(t)).toBe("2026-01-01");
  expect(todayKey(t, "America/Sao_Paulo")).toBe("2026-01-01");
  expect(todayKey(t, "UTC")).toBe("2026-01-02");
  expect(todayKey(t, "Fuso/Inexistente")).toBe("2026-01-01");
});

it("compra sem resposta segura o orçamento e conta o gasto quando a confirmação chega atrasada",async()=>{
  const rid=store.addRule("snipe",{...spec,qty_max:3});store.setSetting("sniper_enabled","1");
  let deliver!:(r:any)=>void;
  const late=new Promise<any>((r)=>{deliver=r;});
  vi.mocked(conn.market.comprar).mockResolvedValueOnce({status:"timeout",detail:"sem resposta",late});
  await tick();
  expect(store.ruleSpent(rid,svc._today())).toBe(0);
  expect(Object.values(svc._reserved)).toEqual([240]); // 3 × 80 seguem reservados
  deliver({status:"comprado",total:240});
  await new Promise((r)=>setTimeout(r,0));
  expect(store.accountSpent(rid,1,svc._today())).toBe(240);
  expect(Object.values(svc._reserved)).toEqual([0]);
  expect(store.marketLog()[0].status).toBe("comprado");
});
it("compra sem resposta que nunca se confirma libera a reserva sem contar gasto",async()=>{
  const rid=store.addRule("snipe",spec);store.setSetting("sniper_enabled","1");
  vi.mocked(conn.market.comprar).mockResolvedValueOnce({status:"timeout",detail:"sem resposta",late:Promise.resolve(null)});
  await tick();await new Promise((r)=>setTimeout(r,0));
  expect(store.ruleSpent(rid,svc._today())).toBe(0);
  expect(Object.values(svc._reserved)).toEqual([0]);
});

it("dia do jogo (vendas e menor preço) vira à meia-noite de Brasília",()=>{
  expect(gameDayKey(Date.UTC(2026,10,30,2,59)/1000)).toBe("2026-11-29"); // 23:59 em Brasília
  expect(gameDayKey(Date.UTC(2026,10,30,3,0)/1000)).toBe("2026-11-30"); // 00:00 em Brasília
});
