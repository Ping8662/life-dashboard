// 第 3 階段：帳本、項目預算、薪水入帳、發薪精靈、英文課
let C;
export function init(ctx){C=ctx}
const n=v=>Number.isFinite(+v)?+v:0,sum=a=>a.reduce((t,x)=>t+n(x),0);
const IN=['薪水','獎金','兼職','投資','禮金','退款','其他'],ACC=['中國信託','國泰','玉山'];
const PAY=['國泰 CUBE','中信 UniOpen','中信 LINE Pay','玉山 Unicard','現金'];
const DEF=['餐飲','交通','日用','班級','禮物','醫療','五月天','旅遊','奉獻','其他'].map(name=>({name,budget:0}));
const month=()=>C.ymd().slice(0,7);
const cats=()=>C.S().cats||DEF;
const save=patch=>C.saveS({...C.S(),...patch});
export const classLeft=()=>Math.max(0,n(C.S().classTotal??13)-C.exp().filter(e=>e.type==='fixed').length);
export const classDue=()=>Math.max(0,sum(Object.values(C.S().pay||{}).map(p=>p.class))-sum(C.exp().filter(e=>e.type==='fixed').map(e=>e.amount)));
export const reserve=()=>Math.max(0,sum(Object.values(C.S().pay||{}).map(p=>n(p.dca)+n(p.low)))-n(C.S().reserveUsed));
export const needWizard=()=>month()>=(C.S().salaryStart||'2027-01')&&!C.S().pay?.[month()];

// 當月第一次連線打開時補記 1 號薪水；時間記在 1 號，之後對過帳就不會重複加
export function autoSalary(){
  const m=month(),S=C.S();
  if(m<(S.salaryStart||'2027-01')||S.salaryPosted>=m)return;
  const [y,mo]=m.split('-').map(Number);
  C.set('daily_expenses','salary-'+m,{type:'income',cat:'薪水',pay:'中國信託',amount:n(C.plan().salary),date:m+'-01',note:'自動入帳',ts:new Date(y,mo-1,1).getTime()});
  save({salaryPosted:m});
}

const opts=(a,v)=>(v&&!a.includes(v)?[v,...a]:a).map(x=>`<option ${x===v?'selected':''}>${C.esc(x)}</option>`).join('');
const sel=(k,l,a,v)=>`<label class="block text-sm">${l}<select name="${k}">${opts(a,v)}</select></label>`;
const inp=(k,l,v,type='number')=>`<label class="block text-sm">${l}<input name="${k}" type="${type}" value="${C.esc(v)}" ${type==='number'?'min="0" step="any"':''} required></label>`;

export function form(kind,old){
  const o=old||{},k=kind||(o.type==='income'?'in':o.type==='withdraw'?'cash':o.type==='fixed'?'fixed':'out');
  const extra={
    out:()=>sel('cat','項目',cats().map(c=>c.name),o.cat)+sel('pay','支付方式',PAY,o.pay)+`<label class="text-sm"><input type="checkbox" name="fan" ${o.fan?'checked':''}> 從追星小金庫扣</label>`,
    in:()=>sel('cat','類別',IN,o.cat||'獎金')+sel('pay','存入',[...ACC,'現金'],o.pay)+`<label class="block text-sm">用途<select name="to"><option value="">只記錄</option><option value="budget" ${o.budget?'selected':''}>加進本月生活預算</option><option value="fan" ${o.fan?'selected':''}>存進追星小金庫</option></select></label>`,
    cash:()=>sel('pay','從哪個帳戶領',ACC,o.pay),
    fixed:()=>sel('pay','從哪個帳戶轉',ACC,o.pay)
  }[k]();
  C.dialog(`<b>${old?'修改紀錄':{out:'記一筆支出',in:'記一筆收入',cash:'記領錢',fixed:'英文課已轉出'}[k]}</b>${inp('amount','金額',o.amount??(k==='fixed'?C.plan().class:''))}${inp('date','日期',o.date||C.ymd(),'date')}${extra}<input name="note" value="${C.esc(o.note||'')}" placeholder="備註（可不填）">`,({to,...f})=>{
    if(n(f.amount)<=0)return alert('金額要大於 0');
    const {id,...rest}=o,r={...rest,...f,amount:n(f.amount)};
    if(k==='out')r.fan=!!f.fan;
    if(k==='in'){r.type='income';r.budget=to==='budget';r.fan=to==='fan'}
    if(k==='cash'){r.type='withdraw';r.cat='領錢'}
    if(k==='fixed'){r.type='fixed';r.cat='英文課'}
    C.set('daily_expenses',id||crypto.randomUUID(),r);
  });
}
function wizard(){
  const m=month(),p=C.S().pay?.[m]||{...C.plan(),class:classLeft()?C.plan().class:0};
  C.dialog(`<b>${m} 發薪分配</b>${inp('salary','薪水',p.salary)}${inp('dca','定期定額保留',p.dca)}${inp('low','低接保留',p.low)}${inp('class','英文課',p.class)}${inp('fan','追星底薪',p.fan)}<p class="text-sm">剩下的就是本月生活預算。同一個月重新儲存會覆蓋，不會重複累加。</p>`,f=>{
    const x=Object.fromEntries(Object.entries(f).map(([k,v])=>[k,n(v)]));
    if(x.salary<x.dca+x.low+x.class+x.fan)return alert('分配超過薪水');
    save({pay:{...C.S().pay,[m]:x}});
  });
}
function category(i){
  const list=cats(),c=list[i]||{name:'',budget:0};
  C.dialog(`<b>預算項目</b>${inp('name','名稱',c.name,'text')}${inp('budget','每月預算（0＝不設）',c.budget)}${list[i]?'<label class="text-sm"><input type="checkbox" name="remove"> 刪除這個項目（舊紀錄保留）</label>':''}`,f=>{
    const name=f.name.trim(),next=list.map(x=>({...x}));
    if(f.remove)next.splice(i,1);
    else{
      if(!name||list.some((x,j)=>j!==i&&x.name===name))return alert('名稱空白或重複');
      if(list[i]&&name!==c.name)C.exp().filter(e=>!e.type&&e.cat===c.name).forEach(({id,...e})=>C.set('daily_expenses',id,{...e,cat:name}));
      next[list[i]?i:next.length]={name,budget:n(f.budget)};
    }
    save({cats:next});
  });
}

export function render(el){
  const m=month(),e=C.esc,$=C.money,now=C.exp().filter(x=>x.date.startsWith(m));
  const out=now.filter(x=>!x.type&&!x.fan),total=f=>$(sum(now.filter(f).map(x=>x.amount)));
  const names=[...new Set([...cats().map(c=>c.name),...out.map(x=>x.cat)])];
  const allBudget=sum(cats().map(c=>c.budget)),p=C.S().pay?.[m]||C.plan(),living=p.salary-p.dca-p.low-p.class-p.fan;
  const btn=(a,l,id='')=>`<button class="g text-sm" data-l="${a}" data-id="${e(id)}">${l}</button>`;
  el.innerHTML=`<div class="card mb-3 grid grid-cols-2"><div><small>本月收入</small><div class="text-xl font-bold">${total(x=>x.type==='income')}</div></div><div class="stub pl-4"><small>本月支出</small><div class="text-xl font-bold">${total(x=>!x.type||x.type==='fixed')}</div></div></div>
  <div class="flex flex-wrap gap-2 mb-3">${btn('in','記收入')}${btn('cash','記領錢')}${btn('wizard',C.S().pay?.[m]?'修改本月分配':'發薪精靈')}${classLeft()?btn('fixed',`英文課轉出（剩 ${classLeft()} 期）`):''}</div>
  <div class="grid lg:grid-cols-2 gap-3 items-start">
  <section class="card"><h2 class="font-bold mb-2">項目預算</h2>
  ${allBudget>living?`<p class="text-sm text-red-700">項目預算合計 ${$(allBudget)}，超過生活預算 ${$(living)}</p>`:''}
  ${names.map(name=>{const i=cats().findIndex(c=>c.name===name),b=n(cats()[i]?.budget),used=sum(out.filter(x=>x.cat===name).map(x=>x.amount));return `<div class="py-2 border-t text-sm"><div class="flex justify-between items-center"><span>${e(name)}</span><span>${$(used)}${b?' / '+$(b):''} ${b&&used>b?`<b class="text-red-700">超支 ${$(used-b)}</b>`:b?'剩 '+$(b-used):''} ${i>=0?btn('cat','改',i):''}</span></div>${b?`<div class="h-2 rounded bg-stone-200 mt-1"><div class="h-2 rounded ${used>b?'bg-red-700':'on'}" style="width:${Math.min(100,used/b*100)}%"></div></div>`:''}</div>`}).join('')}
  <div class="mt-2">${btn('cat','＋ 新增項目',-1)}</div></section>
  <section class="card"><h2 class="font-bold mb-2">保留款</h2>
  <p class="text-sm mb-2">定期定額與低接 ${$(reserve())}　英文課待轉 ${$(classDue())} ${reserve()?btn('zero','年初轉帳後歸零'):''}</p>
  <h2 class="font-bold mb-2">最近的收支</h2>${[...C.exp()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,30).map(x=>`<div class="flex justify-between gap-2 py-2 border-t text-sm"><span>${e(x.date.slice(5))} ${e(x.cat)} ${e(x.note)}<br><small>${e(x.pay)}${x.fan?'（追星）':''}${x.budget?'（加入預算）':''}</small></span><span class="text-right">${x.type==='income'?'＋':x.type==='withdraw'?'':'－'}${$(x.amount)}<br>${btn('edit','改',x.id)} ${btn('rm','刪',x.id)}</span></div>`).join('')||'還沒有收支紀錄。'}</section></div>`;
}
document.addEventListener('click',ev=>{
  const t=ev.target.closest('[data-l]');if(!t||!C)return;
  const {l,id}=t.dataset;
  if(['in','cash','fixed'].includes(l))form(l);
  if(l==='wizard')wizard();
  if(l==='cat')category(+id);
  if(l==='edit')form(null,C.exp().find(x=>x.id===id));
  if(l==='rm'&&confirm('刪除這筆紀錄？'))C.del('daily_expenses',id);
  if(l==='zero'&&confirm('已把保留款轉到股票帳戶？歸零後重新累積')){save({reserveUsed:n(C.S().reserveUsed)+reserve()});C.render()}
});
