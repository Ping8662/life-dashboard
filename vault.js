// 第 2 階段：帳戶、資金池、持股、股息、定期定額、備份匯入
// 餘額一律由紀錄算出：帳戶＝校正值＋之後的收支；資金池＝匯入基準＋新系統的異動
const BANK={ctbc:'中國信託',cathay:'國泰',yushan:'玉山'},BROKER={yushan:'玉山',cathay:'國泰'},POOL={fund:'低接',dividend:'股息',dca:'定期定額'};
const PAYBANK={'國泰 CUBE':'cathay','中信 UniOpen':'ctbc','中信 LINE Pay':'ctbc','玉山 Unicard':'yushan','中國信託':'ctbc','國泰':'cathay','玉山':'yushan'};
const COLS=['holdings','dividends','dca_settings','fund_transactions','withheld_expenses','bank_balances','pools','drafts'];
let C,D=Object.fromEntries(COLS.map(c=>[c,[]]));
export function start(ctx){C=ctx;COLS.forEach(c=>C.watch(c,a=>D[c]=a))}

const n=v=>Number.isFinite(+v)?+v:0,sum=(a,f)=>a.reduce((t,x)=>t+n(f(x)),0);
const opts=(o,v)=>Object.entries(o).map(([k,l])=>`<option value="${k}" ${k===v?'selected':''}>${l}</option>`).join('');
const pick=(name,label,o,v)=>`<label class="block text-sm">${label}<select name="${name}">${opts(o,v)}</select></label>`;
const num=(k,l,v='')=>`<label class="block text-sm">${l}<input name="${k}" type="number" step="any" value="${v}" required></label>`;
const live=()=>D.fund_transactions.filter(t=>t.live);
const poolBal=k=>Math.round((n(D.pools.find(p=>p.id==='balances')?.[k])+sum(live(),t=>t.moves?.pool?.[k]))*100)/100;
function bankBal(b){
  const o=D.bank_balances.find(x=>x.id===b),at=n(o?.at);
  return n(o?.balance)+sum(live().filter(t=>t.ts>at),t=>t.moves?.bank?.[b])
    +sum(C.exp().filter(e=>e.ts>at&&PAYBANK[e.pay]===b),e=>e.type==='income'?e.amount:-e.amount);
}
const CUR={USD:'美金',JPY:'日圓',EUR:'歐元',GBP:'英鎊',CNY:'人民幣',HKD:'港幣',AUD:'澳幣',KRW:'韓元'};
// 外幣持有：依流水順序算平均成本，不抓即時匯率
function fxHold(skip){
  const g={};
  live().filter(t=>t.fx&&t.id!==skip).sort((a,b)=>a.ts-b.ts).forEach(t=>{
    const {bank,cur,qty,cost}=t.fx,h=g[bank+cur]??={bank,cur,qty:0,cost:0};
    if(qty<0)h.cost-=h.qty?h.cost/h.qty*-qty:0;else h.cost+=cost;
    h.qty+=qty;
  });
  return Object.values(g).filter(h=>h.qty>0);
}
function holdings(){
  const g={};
  [...D.holdings].sort((a,b)=>String(a.date).localeCompare(b.date)||n(a.timestamp?.seconds)-n(b.timestamp?.seconds)).forEach(t=>{
    const h=g[(t.account||'yushan')+'_'+t.ticker]??={ticker:t.ticker,account:t.account||'yushan',shares:0,cost:0};
    const q=Math.abs(n(t.shares));
    if(t.action==='sell'||t.shares<0){const avg=h.shares?h.cost/h.shares:0;h.shares=Math.max(0,h.shares-q);h.cost=h.shares*avg}
    else{h.shares+=q;h.cost+=q*n(t.purchasePrice)}
  });
  return Object.values(g).filter(h=>h.shares>1e-8).map(h=>({...h,div:sum(D.dividends.filter(d=>d.ticker===h.ticker&&(d.account||'yushan')===h.account),d=>d.netAmount)}));
}

// 一個操作＝一筆流水（含帳戶與資金池增減），撤銷就是刪掉它
function post(op){
  const amt=n(op.amount),a=op.broker,moves={bank:{},pool:{}},add=(t,k,v)=>moves[t][k]=(moves[t][k]||0)+v,id=op.id||crypto.randomUUID();
  let note='',ref=null,fx=null;
  if(op.kind==='buy'){
    const k=op.pool+'_'+a;
    if(amt>poolBal(k))return alert(`${BROKER[a]}${POOL[op.pool]}池餘額不足`),false;
    add('pool',k,-amt);add('bank',a,-amt);ref=['holdings',{ticker:op.ticker,shares:n(op.shares),purchasePrice:amt/n(op.shares),account:a,action:'buy',source:'manual',deductPool:k,date:op.date}];note=`買進 ${op.ticker} ${op.shares} 股（${BROKER[a]}${POOL[op.pool]}）`;
  }else if(op.kind==='sell'){
    const h=holdings().find(h=>h.ticker===op.ticker&&h.account===a);
    if(!h||n(op.shares)>h.shares+1e-8)return alert('庫存股數不足'),false;
    add('pool','fund_'+a,amt);add('bank',a,amt);ref=['holdings',{ticker:op.ticker,shares:n(op.shares),purchasePrice:amt/n(op.shares),account:a,action:'sell',source:'manual',date:op.date}];note=`賣出 ${op.ticker} ${op.shares} 股（${BROKER[a]}）`;
  }else if(op.kind==='div'){
    const net=amt-10;if(net<=0)return alert('股息需大於手續費 10 元'),false;
    add('pool','dividend_'+a,net);add('bank',a,net);ref=['dividends',{ticker:op.ticker,amount:amt,netAmount:net,account:a,date:op.date}];note=`${op.ticker} 股息入帳（扣 10 元）`;
  }else if(op.kind==='move'){
    if(op.from!==op.to){add('bank',op.from,-amt);add('bank',op.to,amt)}
    if(op.pool){if(!BROKER[op.to])return alert('資金池只能放在玉山或國泰'),false;add('pool',op.pool+'_'+op.to,amt)}
    note=`${BANK[op.from]} → ${BANK[op.to]}${op.pool?'（'+POOL[op.pool]+'池）':''}`;
  }else if(op.kind.startsWith('fx')){
    const q=Math.floor(n(op.fx)),twd=Math.ceil(amt-1e-6),name=CUR[op.cur];
    if(q<=0)return alert('外幣金額至少要 1'),false;
    if(op.kind==='fxsell'){
      if(q>(fxHold(op.id).find(h=>h.bank===a&&h.cur===op.cur)?.qty||0))return alert('外幣持有不足'),false;
      add('bank',a,twd);
    }else if(op.kind==='fxbuy')add('bank',a,-twd);
    fx={bank:a,cur:op.cur,qty:op.kind==='fxsell'?-q:q,cost:op.kind==='fxbuy'||op.kind==='fxinit'?twd:0};
    note=`${BROKER[a]} ${{fxbuy:'買入',fxsell:'換回',fxint:'利息',fxinit:'原有持有'}[op.kind]} ${name} ${q.toLocaleString()}`;
  }else{add('pool','dca_'+a,-amt);add('pool','fund_'+a,amt);note=`${op.ticker} 未成交，預算轉低接池`}
  const b=C.batch();
  if(ref)b.set(C.ref(ref[0],id),{...ref[1],txId:id,timestamp:{seconds:Math.floor(Date.now()/1000)}});
  b.set(C.ref('fund_transactions',id),{live:true,ts:op.ts||Date.now(),type:op.kind,note,amount:fx?Math.ceil(amt-1e-6):amt,moves,ref:ref?.[0]||'',...(fx?{fx}:{}),...(op.dcaId?{dcaId:op.dcaId,month:op.month}:{})});
  b.commit().catch(e=>alert('入帳失敗：'+e.code));return true;
}
function submit(op){
  if(!n(op.amount)&&!n(op.fx))return alert('金額不可為 0');
  if(navigator.onLine)post(op);
  else{C.set('drafts',crypto.randomUUID(),op);alert('目前離線，已存為待確認草稿')}
}
const who=(o={})=>pick('broker','券商',BROKER,o.broker)+`<label class="block text-sm">股票代號<input name="ticker" value="${C.esc(o.ticker||'')}" required></label>`;
const date=()=>`<label class="block text-sm">日期<input name="date" type="date" value="${C.ymd()}" required></label>`;
function fxForm(t){
  const f0=t?.fx||{},box=(k,l,v='')=>`<label class="block text-sm">${l}<input name="${k}" type="number" step="any" min="0" value="${v}"></label>`;
  C.dialog(`<b>${t?'修改':''}外幣紀錄</b>${pick('kind','類型',{fxbuy:'台幣買外幣',fxsell:'外幣換回台幣',fxint:'利息',fxinit:'原有持有（不扣帳戶）'},t?.type)}${pick('broker','銀行',BROKER,f0.bank)}${pick('cur','幣別',CUR,f0.cur)}${box('fx','外幣金額',t?Math.abs(f0.qty):'')}${box('rate','匯率（例如 4.152，填了會自動算台幣）')}${box('amount','或直接填台幣金額',t?t.amount:'')}<p class="text-sm">利息不用填匯率和台幣。</p>`,({rate,...f})=>{
    if(n(rate)>0)f.amount=Math.ceil(Math.floor(n(f.fx))*n(rate)-1e-6);
    if(f.kind==='fxint')f.amount=0;
    else if(n(f.amount)<=0)return alert('請填匯率或台幣金額');
    submit({...f,...(t?{id:t.id,ts:t.ts}:{})});
  });
}
function form(kind,o={}){
  const body={
    buy:()=>who(o)+pick('pool','扣哪個池',POOL,o.pool)+num('shares','股數（美股可小數）')+num('amount','實際扣款台幣（含手續費）',o.amount)+'<p class="hint text-sm font-bold"></p>'+date(),
    sell:()=>who(o)+num('shares','股數')+'<p class="hint text-sm font-bold"></p>'+num('amount','實際入帳台幣')+date(),
    div:()=>who(o)+num('amount','股息金額（未扣手續費）')+date(),
    move:()=>pick('from','從',BANK,'ctbc')+pick('to','到（同一家＝只調整池子，可填負數）',BANK,'yushan')+pick('pool','放進資金池',{'':'不放',...POOL})+num('amount','金額')
  }[kind]();
  C.dialog(`<b>${{buy:'買進',sell:'賣出',div:'股息登記',move:'轉帳／分配資金池'}[kind]}</b>${body}`,f=>{
    const op={kind,...f,ticker:tk(f.ticker)};
    if((kind==='buy'||kind==='sell')&&!sane({...op,shares:n(f.shares),amount:n(f.amount)}))return;
    submit(op);
  });
}
function dca(x={}){
  C.dialog(`<b>定期定額約定</b>${who({broker:x.account,ticker:x.ticker})}${num('day','每月幾號',x.day)}${num('amount','台幣金額',x.amount)}`,f=>C.set('dca_settings',x.id||crypto.randomUUID(),{ticker:f.ticker.trim().toUpperCase(),account:f.broker,day:n(f.day),amount:n(f.amount)}));
}

function preview(j){
  if(!j?.fundsPool||!Array.isArray(j.holdings))return alert('這不是小金庫備份檔');
  const map={holdings:j.holdings,dividends:j.dividends,dca_settings:j.dcaSettings,fund_transactions:j.fundTransactions,withheld_expenses:j.withheldExpenses};
  const rows=Object.entries(map).map(([c,a=[]])=>{const d=a.map(x=>x.date).filter(Boolean).sort();return `<li>${c}：${a.length} 筆${d.length?`（${d[0]}～${d.at(-1)}）`:''}，已存在 ${a.filter(x=>D[c].some(y=>y.id===x.id)).length}</li>`}).join('');
  C.dialog(`<b>匯入預覽</b><ul class="text-sm">${rows}</ul><p class="text-sm">同一筆會以備份為準。資金池以備份餘額為基準，歷史紀錄不會再扣款。新系統已入帳 ${live().length} 筆。銀行餘額不匯入。</p><label class="text-sm"><input type="checkbox" name="wipe"> 先清除現有金庫紀錄（會先下載一份現況）</label>`,async f=>{
    const writes=[];
    if(f.wipe){
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(D)],{type:'application/json'}));a.download=`金庫匯入前_${C.ymd()}.json`;a.click();
      Object.keys(map).forEach(c=>D[c].forEach(x=>writes.push(b=>b.delete(C.ref(c,x.id)))));
    }
    Object.entries(map).forEach(([c,a=[]])=>a.forEach(({id,...x})=>id&&writes.push(b=>b.set(C.ref(c,id),x))));
    const p={};Object.keys(BROKER).forEach(k=>Object.keys(POOL).forEach(t=>p[t+'_'+k]=n(j.fundsPool[t+'_'+k])));
    writes.push(b=>b.set(C.ref('pools','balances'),p));
    for(let i=0;i<writes.length;i+=400){const b=C.batch();writes.slice(i,i+400).forEach(w=>w(b));b.commit().catch(e=>alert('匯入失敗：'+e.code))}
    alert('已送出匯入');
  });
}

export function stats(){
  const list=holdings(),all=list.map(h=>[h.ticker+' '+BROKER[h.account],h.cost]).sort((a,b)=>b[1]-a[1]);
  const assets=all.slice(0,8),rest=sum(all.slice(8),a=>a[1]);
  if(rest)assets.push(['其他股票',rest]);
  const pools=sum(Object.keys(POOL),t=>sum(Object.keys(BROKER),b=>poolBal(t+'_'+b)));
  return {assets,dividends:D.dividends,cost:sum(list,h=>h.cost),pools,plan:sum(D.dca_settings,x=>x.amount),
    dca:D.holdings.filter(h=>h.action!=='sell'&&(h.source==='dca'||h.deductPool?.startsWith('dca')))};
}
let sub='pool',who2='all',el0,page=0,q='';
const tk=v=>String(v||'').replace(/\s/g,'').toUpperCase();
// 防呆：只提醒，確認後仍可儲存
function sane({ticker,broker,shares,amount,date,plan}){
  const price=amount/shares,same=D.holdings.filter(h=>tk(h.ticker)===ticker),w=[];
  const last=[...same].sort((a,b)=>String(b.date).localeCompare(a.date))[0];
  if(last&&Math.abs(price/last.purchasePrice-1)>0.3)w.push(`單價 ${price.toFixed(2)} 和上次 ${(+last.purchasePrice).toFixed(2)} 差很多，股數和均價是不是填反了？`);
  if(!same.length){const like=D.holdings.find(h=>tk(h.ticker).replace(/^0+/,'')===ticker.replace(/^0+/,''));w.push(`沒有 ${ticker} 的紀錄${like?`，是不是 ${tk(like.ticker)}？`:'，請確認代號'}`)}
  if(same.some(h=>h.date===date&&(h.account||'yushan')===broker&&Math.abs(h.shares)===shares&&Math.abs(h.purchasePrice-price)<0.01))w.push('同一天已有一筆相同的紀錄，是否重複登記？');
  if(plan&&Math.abs(amount/plan-1)>0.2)w.push(`金額 ${C.money(amount)} 和計畫 ${C.money(plan)} 差超過 20%`);
  return !w.length||confirm(w.join('\n')+'\n\n確定要儲存嗎？');
}
document.addEventListener('input',ev=>{
  const f=ev.target.form,h=f?.querySelector('.hint');if(!h)return;
  const q=n(f.shares?.value),p=n(f.price?.value),t=n((f.total||f.amount)?.value);
  h.textContent=q&&(t||p)?(t?`${q} 股，合計 ${C.money(t)}，均價 ${(t/q).toFixed(2)}`:`${q} 股 × ${p} = ${C.money(Math.ceil(q*p-1e-6))}`):'';
});
// 一次性修正舊資料
function fixes(){
  const out=[],H=D.holdings,set=(h,patch,label)=>out.push({label,run:b=>{const {id,...x}=h;b.set(C.ref('holdings',id),{...x,...patch})}});
  H.forEach(h=>{
    const t=tk(h.ticker);
    if(t==='2330'&&h.account==='cathay'&&h.date==='2026-11-06'&&+h.shares===2040&&+h.purchasePrice===2)set(h,{shares:2,purchasePrice:2040},'11/06 國泰 2330：2,040 股×2 → 2 股×2,040');
    else if(t==='2454'&&h.ticker!==t)set(h,{ticker:t},'國泰 2454：去掉代號空白');
    else if(t==='9816'&&(h.account||'yushan')==='yushan'&&+h.shares===2000)set(h,{ticker:'009816'},'玉山 9816 → 009816');
  });
  const dup=H.filter(h=>h.ticker==='0050'&&h.date==='2026-12-18'&&+h.shares===48&&+h.purchasePrice===92.6&&(h.account||'yushan')==='yushan');
  if(dup.length===2&&!D.fund_transactions.some(t=>t.id==='fix-1218'))out.push({label:'12/18 玉山 0050：刪除重複的一筆，$4,445 轉入國泰低接池',run:b=>{b.delete(C.ref('holdings',dup[1].id));b.set(C.ref('fund_transactions','fix-1218'),{live:true,ts:Date.now(),type:'fix',note:'12/18 重複登記退回（國泰低接池）',amount:4445,moves:{bank:{},pool:{fund_cathay:4445}},ref:''})}});
  return out;
}
function applyFix(){
  const list=fixes();
  if(!navigator.onLine)return alert('請連線後再修正');
  if(!confirm('即將修改：\n'+list.map(f=>f.label).join('\n')))return;
  const b=C.batch();list.forEach(f=>f.run(b));b.commit().catch(e=>alert('修正失敗：'+e.code));
}
function editHolding(h){
  const box=(k,l,v,t='number')=>`<label class="block text-sm">${l}<input name="${k}" type="${t}" step="any" value="${C.esc(v)}" required></label>`;
  C.dialog(`<b>修改歷史紀錄</b><p class="text-sm">只改持股，不動資金池和銀行餘額。</p>${pick('account','券商',BROKER,h.account||'yushan')}${box('ticker','代號',tk(h.ticker),'text')}${box('date','日期',h.date,'date')}${box('shares','股數',Math.abs(h.shares))}${box('price','單價',h.purchasePrice)}<p class="hint text-sm font-bold"></p>`,f=>{
    const {id,...x}=h;if(n(f.shares)<=0||n(f.price)<=0)return alert('股數和單價要大於 0');
    C.set('holdings',id,{...x,account:f.account,ticker:tk(f.ticker),date:f.date,shares:(h.shares<0?-1:1)*n(f.shares),purchasePrice:n(f.price)});
  });
}
const thisMonth=()=>C.ymd().slice(0,7);
const done=x=>live().some(t=>t.dcaId===x.id&&t.month===thisMonth());
function calendar(){
  const now=new Date(),y=now.getFullYear(),mo=now.getMonth(),blank=(new Date(y,mo,1).getDay()+6)%7,days=new Date(y,mo+1,0).getDate();
  return `<div class="grid grid-cols-7 gap-1 my-2 text-center text-xs">${[...'一二三四五六日'].map(d=>`<small>${d}</small>`).join('')}${'<i></i>'.repeat(blank)}${Array.from({length:days},(_,i)=>{
    const list=D.dca_settings.filter(x=>n(x.day)===i+1),one=list.length===1;
    return `<div class="rounded-md py-1 ${list.length?'on cursor-pointer':''}" ${one?`data-v="settle" data-id="${C.esc(list[0].id)}"`:''}>${i+1}${list.map(x=>`<button class="block w-full ${one?'':'underline'}" style="font-size:11px" ${one?'':`data-v="settle" data-id="${C.esc(x.id)}"`}>${done(x)?'✓ ':''}${C.esc(x.ticker)}</button>`).join('')}</div>`}).join('')}</div><small>點格子登記；一天有多檔時點代號。✓＝本月已登記</small>`;
}
function settle(x){
  if(done(x))return alert(`${x.ticker} 這期本月已登記。要改的話，請到「資金流水」撤銷後重登。`);
  const month=thisMonth(),d=document.querySelector('#dlg'),us=/^[A-Z]+$/.test(tk(x.ticker));
  const box=(k,l)=>`<input name="${k}" type="number" step="any" min="0" placeholder="${l}">`;
  d.innerHTML=`<form method="dialog" class="space-y-3"><h2 class="text-lg">執行定期定額 - ${n(x.day)} 日</h2><p class="text-sm">標的 <b>${C.esc(x.ticker)}</b>，計畫金額 <b>${C.money(n(x.amount))}</b>，扣定期定額池</p>
  <div class="grid sm:grid-cols-2 gap-3">
  <div class="rounded-xl border p-3 space-y-2" style="background:#EDF3EE;border-color:#A9C2AE"><b>✅ 成交</b><select name="broker">${opts(BROKER,x.account)}</select>${box('shares','實際股數')}${box('price','實際均價')}${us?box('total','實際扣款台幣'):''}<input name="date" type="date" value="${month}-${String(Math.min(n(x.day),28)).padStart(2,'0')}"><p class="hint text-sm font-bold"></p><button class="b w-full" value="ok">確認成交並扣款</button></div>
  <div class="rounded-xl border p-3 flex flex-col gap-2" style="background:#F6EDE8;border-color:#D4BBAA"><b>❌ 未成交</b><p class="text-sm grow">計畫金額全額轉入同券商的低接池。</p><button class="g w-full" style="background:#8A5A44;color:#fff" value="miss">確認未成交並結算</button></div></div>
  <button class="g w-full" value="x">取消</button></form>`;
  d.onclose=()=>{
    const f=Object.fromEntries(new FormData(d.firstChild)),r=d.returnValue,ticker=tk(x.ticker);
    if(r==='miss')return submit({kind:'miss',broker:f.broker,ticker,amount:n(x.amount),date:f.date,dcaId:x.id,month});
    if(r!=='ok')return;
    const shares=n(f.shares),amount=n(f.total)||Math.ceil(shares*n(f.price)-1e-6);
    if(shares<=0||amount<=0||!f.date)return alert('請填股數、均價和日期');
    if(sane({ticker,broker:f.broker,shares,amount,date:f.date,plan:n(x.amount)}))submit({kind:'buy',pool:'dca',broker:f.broker,ticker,shares,amount,date:f.date,dcaId:x.id,month});
  };
  d.returnValue='';d.showModal();
}
export function render(el){
  el0=el;
  const m=C.money,e=C.esc,banks=Object.keys(BANK),bal=Object.fromEntries(banks.map(b=>[b,bankBal(b)]));
  const locked=b=>BROKER[b]?sum(Object.keys(POOL),t=>poolBal(t+'_'+b)):0;
  const free=sum(banks,b=>bal[b]-locked(b))-sum(D.withheld_expenses,x=>x.amount)-C.fan()-C.held();
  const btn=(a,l,id='',on)=>`<button class="g text-sm ${on?'on':''}" data-v="${a}" data-id="${e(id)}">${l}</button>`;
  const row=(l,r)=>`<div class="flex justify-between items-center gap-2 py-1 border-t text-sm"><span>${l}</span><span class="text-right">${r}</span></div>`;
  const card=(t,body)=>`<section class="card"><h2 class="font-bold mb-2">${t}</h2>${body}</section>`;
  const table=(head,rows)=>`<div class="overflow-x-auto"><table class="w-full text-sm whitespace-nowrap"><tr>${head.map(h=>`<th class="text-left py-2 pr-3 font-normal" style="color:#6F6861">${h}</th>`).join('')}</tr>${rows.map(r=>`<tr class="border-t">${r.map(c=>`<td class="py-2 pr-3">${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const tabs=`<div class="card !p-1 grid grid-cols-3 gap-1 mb-3">${[['pool','資金池＋定期定額'],['stock','持股庫存'],['div','股息']].map(([k,l])=>btn('sub',l,k,sub===k)).join('')}</div>`;
  let body='';
  if(sub==='pool'){
    const tint={fund:'#fff',dividend:'#EDF3EE',dca:'#F6F0E4'};
    body=`<div class="card mb-3"><small>可動用現金</small><div class="text-3xl font-bold">${m(free)}</div><small>帳戶合計 − 資金池 − 預扣 − 追星金庫 − 發薪保留款與英文課待轉</small></div>
    <div class="grid md:grid-cols-3 gap-3 mb-3">${Object.entries(POOL).map(([t,l])=>`<div class="card flex justify-between items-center gap-2" style="background:${tint[t]}"><div><small>${l}資金</small><div class="text-3xl font-bold">${m(sum(Object.keys(BROKER),b=>poolBal(t+'_'+b)))}</div></div><div class="text-right text-sm">${Object.entries(BROKER).map(([b,bl])=>`<div>${bl} <b>${poolBal(t+'_'+b).toLocaleString()}</b></div>`).join('')}</div></div>`).join('')}</div>
    <div class="flex flex-wrap gap-2 mb-3">${btn('move','轉帳／分配')}${btn('fx','外幣')}</div>
    <div class="grid lg:grid-cols-2 gap-3 items-start">
    ${D.drafts.length?card('待確認草稿',D.drafts.map(d=>row(`${e(d.kind)} ${e(d.ticker||'')} ${m(n(d.amount))}`,btn('ok','入帳',d.id)+btn('drop','刪除',d.id))).join('')):''}
    ${card('帳戶',banks.map(b=>row(`${BANK[b]} <b>${m(bal[b])}</b>${bal[b]<locked(b)?'<br><small class="text-red-700">餘額低於資金池，投資款被動用了</small>':''}`,btn('bank','對帳',b))).join(''))}
    ${card('外幣持有',fxHold().map(h=>row(`${BROKER[h.bank]} ${CUR[h.cur]} <b>${Math.floor(h.qty).toLocaleString()}</b>`,`成本 ${m(Math.ceil(h.cost-1e-6))}　均價 ${(h.cost/h.qty).toFixed(3)}`)).join('')||'按上方「外幣」新增。')}
    ${card('定期定額　'+m(sum(D.dca_settings,x=>x.amount))+'／月',btn('dca','新增')+calendar()+[...D.dca_settings].sort((a,b)=>a.day-b.day).map(x=>row(`${n(x.day)} 號 ${e(x.ticker)} ${BROKER[x.account]||'未指定券商'}　${m(n(x.amount))}`,btn('settle',done(x)?'✓':'登記',x.id)+btn('dca','改',x.id)+btn('rm','刪',x.id))).join(''))}
    <div class="space-y-3">${card('預扣支出',btn('hold','新增')+D.withheld_expenses.map(x=>row(`${e(x.item)} ${m(n(x.amount))}`,btn('paid','移除',x.id))).join(''))}
    ${card('資金流水',[...D.fund_transactions].sort((a,b)=>(b.ts||b.timestamp?.seconds*1000||0)-(a.ts||a.timestamp?.seconds*1000||0)).slice(0,10).map(t=>row(e(t.note),m(n(t.amount))+(t.live&&t.type!=='fix'?' '+(t.fx?btn('fxedit','改',t.id):'')+btn('undo','撤銷',t.id):''))).join(''))}
    ${card('匯入舊版小金庫備份','<input type="file" id="vfile" accept=".json">')}</div></div>`;
  }else if(sub==='stock'){
    const list=holdings().filter(h=>who2==='all'||h.account===who2).sort((a,b)=>b.cost-a.cost);
    const pages=Math.max(1,Math.ceil(list.length/10));page=Math.min(page,pages-1);
    const recent=D.holdings.filter(h=>!q||tk(h.ticker)===q).sort((a,b)=>String(b.date).localeCompare(a.date)||n(b.timestamp?.seconds)-n(a.timestamp?.seconds)).slice(0,q?undefined:10);
    body=`<div class="flex flex-wrap gap-2 mb-3">${btn('buy','買進')}${btn('sell','賣出')}${fixes().length?btn('fix','修正舊資料'):''}</div>
    ${card('持股庫存',`<div class="flex gap-2 mb-2">${[['all','全部'],['yushan','玉山'],['cathay','國泰']].map(([k,l])=>btn('who',l,k,who2===k)).join('')}</div>`+table(['代號','券商','股數','均價','折抵後均價','總成本'],list.slice(page*10,page*10+10).map(h=>[`<b>${e(h.ticker)}</b>`,BROKER[h.account],(+h.shares.toFixed(5)).toLocaleString(),(h.cost/h.shares).toFixed(2),(Math.max(0,h.cost-h.div)/h.shares).toFixed(2),m(h.cost)]))+`<div class="flex justify-center items-center gap-3 mt-2 text-sm">${btn('page','‹ 上一頁',page-1)}<span>${page+1} / ${pages}（共 ${list.length} 支）</span>${btn('page','下一頁 ›',page+1)}</div>`)}
    <div class="mt-3">${card(q?`${e(q)} 全部紀錄（${recent.length} 筆）`:'最新 10 筆異動',`<div class="flex gap-2 mb-2"><input id="vq" placeholder="搜尋代號後按 Enter" value="${e(q)}">${q?btn('clear','清除'):''}</div>`+table(['日期','代號','帳戶','異動','單價','總額','來源','操作'],recent.map(h=>[e(h.date),`<b>${e(tk(h.ticker))}</b>`,BROKER[h.account||'yushan'],`${h.action==='sell'||h.shares<0?'賣出':'買入'} ${Math.abs(h.shares)} 股`,n(h.purchasePrice).toFixed(2),m(Math.abs(h.shares)*h.purchasePrice),h.source==='dca'||h.deductPool?.startsWith('dca')?'定期定額':h.source==='import'?'歷史匯入':'手動登記',h.txId?btn('undo','撤銷',h.txId):btn('hedit','改',h.id)+btn('hdel','刪',h.id)])))}</div>`;
  }else{
    const list=[...D.dividends].sort((a,b)=>String(b.date).localeCompare(a.date)),y=C.ymd().slice(0,4);
    body=`<div class="flex gap-2 mb-3">${btn('div','股息登記')}</div>${card(`股息紀錄　今年 ${m(sum(list.filter(d=>String(d.date).startsWith(y)),d=>d.netAmount))}`,table(['日期','代號','券商','股息','實收'],list.map(d=>[e(d.date),`<b>${e(d.ticker)}</b>`,BROKER[d.account||'yushan'],m(n(d.amount)),m(n(d.netAmount))])))}`;
  }
  el.innerHTML=tabs+body;
  const search=el.querySelector('#vq');
  if(search)search.onchange=()=>{q=tk(search.value);render(el)};
  const file=el.querySelector('#vfile');
  if(file)file.onchange=ev=>ev.target.files[0]?.text().then(t=>preview(JSON.parse(t))).catch(()=>alert('檔案讀不出來'));
}
document.addEventListener('click',ev=>{
  const t=ev.target.closest('[data-v]');if(!t||!C)return;
  const {v,id}=t.dataset,x=D.dca_settings.find(d=>d.id===id);
  if(['buy','sell','div','move'].includes(v))form(v);
  if(v==='dca')dca(x);
  if(v==='sub'){sub=id;render(el0)}
  if(v==='who'){who2=id;page=0;render(el0)}
  if(v==='page'){page=Math.max(0,+id);render(el0)}
  if(v==='clear'){q='';render(el0)}
  if(v==='fix')applyFix();
  if(v==='hedit')editHolding(D.holdings.find(h=>h.id===id));
  if(v==='hdel'&&confirm('刪除這筆歷史紀錄？只改持股，不動資金池和銀行餘額'))C.del('holdings',id);
  if(v==='settle'&&x)settle(x);
  if(v==='fx')fxForm();
  if(v==='fxedit')fxForm(D.fund_transactions.find(d=>d.id===id));
  if(v==='rm'&&confirm('刪除這筆約定？'))C.del('dca_settings',id);
  if(v==='bank')C.dialog(`<b>${BANK[id]}對帳</b>${num('balance','網銀目前餘額',Math.round(bankBal(id)))}`,f=>C.set('bank_balances',id,{bankName:BANK[id],balance:n(f.balance),at:Date.now()}));
  if(v==='hold')C.dialog(`<b>預扣支出</b><input name="item" placeholder="項目" required>${num('amount','金額')}`,f=>C.set('withheld_expenses',crypto.randomUUID(),{item:f.item,amount:n(f.amount)}));
  if(v==='paid'&&confirm('移除這筆預扣？付款請另外記支出'))C.del('withheld_expenses',id);
  if(v==='ok'){const d=D.drafts.find(d=>d.id===id);if(!navigator.onLine)alert('請連線後再入帳');else if(d&&post(d))C.del('drafts',id)}
  if(v==='drop')C.del('drafts',id);
  if(v==='undo'&&confirm('撤銷這筆？帳戶、資金池和庫存會一起還原')){
    if(!navigator.onLine)return alert('請連線後再撤銷');
    const tx=D.fund_transactions.find(d=>d.id===id),b=C.batch();
    if(tx?.ref)b.delete(C.ref(tx.ref,id));
    b.delete(C.ref('fund_transactions',id));b.commit().catch(e=>alert('撤銷失敗：'+e.code));
  }
});
