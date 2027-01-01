import {initializeApp} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,collection,doc,setDoc,deleteDoc,onSnapshot,writeBatch,getDocs} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import config from "./firebase-config.js";
import * as vault from "./vault.js";
import * as ledger from "./ledger.js";
import * as backup from "./backup.js";
import * as growth from "./growth.js";
import * as bingoUI from "./bingo.js";

const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const num=v=>Number.isFinite(+v)?+v:0;
const ymd=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const monday=(d=new Date())=>{const x=new Date(d);x.setHours(12,0,0,0);x.setDate(x.getDate()-(x.getDay()+6)%7);return x};
const money=n=>'$'+Math.round(n).toLocaleString();
const HABITS=[['water','喝水 2,000cc',5,75],['english','英單複習',6,50],['speak','英會話',5,100],['book','看書',4,75],['move','運動',2,75]];
const PAY=['國泰 CUBE','中信 UniOpen','中信 LINE Pay','玉山 Unicard','現金'];
const IN_CATS=['獎金','兼職','投資','禮金','退款','其他'];
const isIn=e=>e.type==='income';
const isOut=e=>!e.type; // 領錢（withdraw）不算收入也不算支出
const CATS=['餐飲','交通','日用','班級','禮物','醫療','五月天','旅遊','奉獻','其他'];
const habits=()=>HABITS.map(([id,name,n,a])=>[id,name,num(S['n_'+id]??n),num(S['amt_'+id]??a)]);
const HKEYS=Object.fromEntries(HABITS.flatMap(([id,name])=>[['n_'+id,name+'：每週目標次數'],['amt_'+id,name+'：達標獎金']]));
const PLAN={salary:53000,dca:30000,low:3000,class:5400,fan:2000};
const PLAN_L={salary:'薪水',dca:'定期定額保留',low:'低接保留',class:'英文課',fan:'追星底薪'};
const BASE={n_water:5,amt_water:75,n_english:6,amt_english:50,n_speak:5,amt_speak:100,n_book:4,amt_book:75,n_move:2,amt_move:75,fStart:'2026-12-21',adj:{},courseDebt:0,selfDebt:0,fTargets:{},fanInit:0,courseInit:0,selfInit:0,streakInit:0,streakWeek:'',salaryStart:'2027-01',salaryPosted:'',classTotal:13,reserveUsed:0,pay:{},wCourse:8,wSelf:24,plans:{}};
let bingo={},S={...BASE},logs={},eng=[],exp=[],tab='today',db,path,pending={};

const set=(col,id,data)=>setDoc(doc(db,path,col,id),col==='daily_expenses'?{ts:Date.now(),...data}:data).catch(e=>alert('寫入失敗：'+e.code));
const del=(col,id)=>deleteDoc(doc(db,path,col,id)).catch(e=>alert('刪除失敗：'+e.code));
const wk=(k=ymd(monday()))=>logs[k]||{};
const plan=()=>{const m=ymd().slice(0,7),k=Object.keys(S.plans||{}).filter(x=>x<=m).sort().pop();return {...PLAN,...(S.plans||{})[k]}};
const count=(w,id)=>Object.values(w[id]||{}).filter(v=>id==='water'?v>=2000:v).length;
const bonuses=()=>Object.values(logs).flatMap(w=>Object.values(w.paid||{}));
const fanTotal=()=>num(S.fanInit)+bingoUI.fanBonus()+Object.values(S.pay||{}).reduce((a,p)=>a+num(p.fan),0)+bonuses().reduce((a,b)=>a+num(b.a),0)+exp.filter(e=>e.fan).reduce((a,e)=>a+(isIn(e)?1:-1)*num(e.amount),0);
function budgetLeft(){
  const m=ymd().slice(0,7),p=S.pay?.[m]||plan();
  const cat=(S.cats||[]).reduce((a,c)=>a+num(c.budget),0); // 有設項目預算就以合計為每月生活預算
  return (cat||p.salary-p.dca-p.low-p.class-p.fan)
   -exp.filter(e=>isOut(e)&&!e.fan&&e.date?.startsWith(m)).reduce((a,e)=>a+num(e.amount),0)
   +exp.filter(e=>isIn(e)&&e.budget&&e.date?.startsWith(m)).reduce((a,e)=>a+num(e.amount),0)
   -bonuses().filter(b=>b.d?.startsWith(m)).reduce((a,b)=>a+num(b.a),0);
}
const sums=a=>a.reduce((t,r)=>({c:t.c+num(r.course),s:t.s+num(r.self)}),{c:0,s:0});
function weekSum(mon){const end=new Date(mon);end.setDate(end.getDate()+6);return sums(eng.filter(r=>r.date>=ymd(mon)&&r.date<=ymd(end)))}
const target=k=>{const key=Object.keys(S.fTargets||{}).filter(x=>x<=k).sort().pop();return key?S.fTargets[key]:[S.wCourse,S.wSelf]};
// 餘額：正數＝待補，負數＝預修。由起算週往後累計「目標－完成」，再加手動調整
function balance(k){
  let c=num(S.courseDebt),f=num(S.selfDebt);
  for(const d=monday(new Date(S.fStart+'T12:00'));ymd(d)<k;d.setDate(d.getDate()+7)){
    const t=weekSum(d),[tc,ts]=target(ymd(d));c+=tc-t.c;f+=ts-t.s;
  }
  Object.entries(S.adj||{}).filter(([w])=>w<=k).forEach(([,[a,b]])=>{c+=a;f+=b});
  return [c,f];
}
// 預修抵得過不足的週，一樣亮燈
const lit=(t,k=ymd(monday()))=>{const [tc,ts]=target(k),[c,f]=k<S.fStart?[0,0]:balance(k);return t.c>=tc+Math.min(0,c)&&t.s>=ts+Math.min(0,f)};
function debt(){
  const k=ymd(monday()),t=weekSum(monday()),[tc,ts]=target(k),[c,f]=balance(k);
  return {c:c-Math.max(0,t.c-tc),s:f-Math.max(0,t.s-ts)};
}
// 本週還需＝目標－可抵的預修－本週已完成
function weekNeed(){
  const k=ymd(monday()),t=weekSum(monday()),goal=target(k),bal=balance(k);
  return [['課程',t.c,'堂'],['自學',t.s,'分']].map(([name,done,u],i)=>{
    const credit=Math.max(0,-bal[i]),used=Math.min(credit,goal[i]),need=Math.max(0,goal[i]-used-done);
    return `<div class="flex justify-between"><span>${name}還需 <b class="text-lg">${need}</b> ${u}</span><small>目標 ${goal[i]}${used?`－預修 ${used}`:''}－已上 ${done}</small></div>`;
  }).join('');
}
function editDebt(){
  const d=debt(),up=v=>Math.max(0,v);
  dialog(`<b>待補與預修</b><p class="text-sm">填「現在」的數字。本週還沒做完的部分，週末結束後會自動加進待補，這裡不用先算。</p>${field('dc','待補課程堂數',up(d.c))}${field('ds','待補自學分數',up(d.s))}${field('pc','預修課程堂數',up(-d.c))}${field('ps','預修自學分數',up(-d.s))}`,f=>{
    const k=ymd(monday()),[a,b]=(S.adj||{})[k]||[0,0];
    S={...S,adj:{...S.adj,[k]:[a+num(f.dc)-num(f.pc)-d.c,b+num(f.ds)-num(f.ps)-d.s]}};set('habits','settings',S);
  });
}
function streak(){
  let d=monday(),n=lit(weekSum(d),ymd(d))?1:0;
  for(let i=0;i<520;i++){
    d.setDate(d.getDate()-7);
    if(S.streakWeek&&ymd(d)<S.streakWeek)return n+num(S.streakInit);
    if(!lit(weekSum(d),ymd(d)))break; n++;
  }
  return n;
}

function habit(id,day,value){
  const key=ymd(monday()),w=structuredClone(wk(key));
  (w[id]??={})[day]=value; w.paid??={};
  const h=habits().find(x=>x[0]===id);
  (w.t??={})[id]=h[2];
  const pay=(key,need,a)=>{if(count(w,id)>=need)w.paid[key]??={d:ymd(),a};else delete w.paid[key]};
  if(id==='speak'){const half=Math.floor(h[3]/2);pay('speak_half',Math.min(3,h[2]),half);pay(id,h[2],h[3]-half)}
  else pay(id,h[2],h[3]);
  logs[key]=w; set('habit_logs',key,w); render();
}

// 打卡月曆：最近 5 週，完成項目越多顏色越深
function heatmap(){
  const start=monday();start.setDate(start.getDate()-28);
  const color=['#EFEBE2','#DFE8E0','#CFDDD1','#A9C2AE','#7F9F89'];
  const cells=Array.from({length:35},(_,i)=>{
    const d=new Date(start);d.setDate(d.getDate()+i);const w=wk(ymd(monday(d))),x=i%7;
    const done=habits().filter(([id])=>id==='water'?w.water?.[x]>=2000:w[id]?.[x]).length;
    return `<div class="rounded-md text-center text-xs py-2" title="完成 ${done} 項" style="background:${color[done]}">${d.getDate()}</div>`;
  }).join('');
  return `<div class="card max-w-md"><h2 class="mb-2">打卡月曆</h2><div class="grid grid-cols-7 gap-1">${[...'一二三四五六日'].map(d=>`<small class="text-center">${d}</small>`).join('')}${cells}</div><small>顏色越深，當天完成越多</small></div><div class="card max-w-md mt-3"><h2 class="mb-2">累計完成天數</h2>${habits().map(([id,name])=>{const days=Object.entries(logs).flatMap(([k,w])=>Object.entries(w[id]||{}).filter(([,v])=>id==='water'?v>=2000:v).map(([i])=>{const d=new Date(k+'T12:00');d.setDate(d.getDate()+ +i);return ymd(d)}));return `<div class="flex justify-between border-t py-1 text-sm"><span>${name}</span><span>本月 ${days.filter(d=>d.startsWith(ymd().slice(0,7))).length}・今年 ${days.filter(d=>d.startsWith(ymd().slice(0,4))).length}</span></div>`}).join('')}</div>`;
}
function growthData(){
  const weeks=Object.keys(logs).sort().slice(-8).map(k=>({week:k,rate:Math.round(habits().filter(([id,,n])=>count(logs[k],id)>=(logs[k].t?.[id]??n)).length/habits().length*100)}));
  const keys=[...new Set(eng.map(r=>ymd(monday(new Date(r.date+'T12:00')))))].sort().reverse().slice(0,12);
  const funday=keys.map(k=>{const t=weekSum(new Date(k+'T12:00'));return {week:k,...t,lit:lit(t,k)}});
  return {stats:vault.stats,weeks,funday,esc,money};
}
// 記下每次加的量，「復原」取消上一次
function water(day,v){
  const key=ymd(monday()),w=wk(key),list=[...(w.waterLog?.[day]||[])];
  const add=v==='undo'?-num(list.pop()):num(v);if(!add)return;
  if(v!=='undo')list.push(add);
  logs[key]={...w,waterLog:{...w.waterLog,[day]:list}};
  habit('water',day,Math.max(0,num(w.water?.[day])+add));
}
function render(){
  if(!path)return;
  document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
  $('#add').hidden=tab==='vault'||tab==='growth';
  const app=$('#app');
  if(tab==='ledger'){ledger.render(app);return}
  if(tab==='vault'){vault.render(app);return}
  if(tab!=='today'){growth.render(app,{...growthData(),daily:heatmap(),bingo:bingoUI.html,exp,cats:S.cats||[]});return}
  const w=wk(),today=(new Date().getDay()+6)%7,left=budgetLeft(),t=weekSum(monday()),all=sums(eng);
  const todo=habits().filter(([id,,n])=>count(w,id)<n&&!(id==='water'?w.water?.[today]>=2000:w[id]?.[today])).map(h=>h[1]);
  const ml=num(w.water?.[today]);
  app.innerHTML=`${ledger.needWizard()?'<p class="card mb-3 text-sm">本月還沒分配薪水，到「帳本」按發薪精靈。</p>':''}
  <h2 class="mb-2">${new Date().toLocaleDateString('zh-TW',{month:'long',day:'numeric',weekday:'short'})}</h2>
  <div class="card ticket grid grid-cols-2 !p-0 mb-3"><div class="p-4"><small>本月生活預算剩餘</small><div class="text-2xl font-bold ${left<0?'text-red-700':''}">${money(left)}</div></div><div class="p-4 stub"><small>追星小金庫</small><div class="text-2xl font-bold">${money(fanTotal())}</div></div></div>
  ${new Date().getHours()>=20&&todo.length?`<p class="card mb-3 text-sm">今天還沒做：${todo.join('、')}</p>`:''}
  <div class="grid lg:grid-cols-2 gap-3 items-start">
  <section class="card"><h2 class="font-bold">本週習慣</h2>
   <div class="text-sm mt-2">今天喝水 ${ml}cc</div><div class="grid grid-cols-4 gap-1 my-2 text-sm">${[250,500,700].map(v=>`<button class="g" data-ml="${v}">+${v}</button>`).join('')}<button class="g" data-ml="undo">復原</button></div>
   <div class="grid grid-cols-2 gap-2">${habits().map(([id,name,n,a])=>`<div ${id==='water'?'':`data-card="${id}"`} class="g !p-2 select-none ${id==='water'?'':'cursor-pointer'} ${(id==='water'?w.water?.[today]>=2000:w[id]?.[today])?'on':''}"><div class="text-sm font-bold">${name}</div><small>本週 ${count(w,id)} 天・目標 ${n}${id==='speak'?`<br>3 天 $${Math.floor(a/2)}・${n} 天共 $${a}${w.paid?.speak?' ✓ 已領':w.paid?.speak_half?' ✓ 已領一半':''}`:`${w.paid?.[id]?' ✓ 已領':'・達標'} $${a}`}</small><div class="grid grid-cols-7 gap-px mt-1">${[...'一二三四五六日'].map((d,i)=>`<button class="rounded text-xs py-2 ${(id==='water'?w.water?.[i]>=2000:w[id]?.[i])?'bg-[#7F9F89]':'bg-white'}" data-h="${id}" data-i="${i}" ${i>today?'disabled style="opacity:.35"':''}>${d}</button>`).join('')}</div></div>`).join('')}</div>
   <button id="cool" class="g w-full mt-2 ${w.cool===ymd()?'on':''}">${w.cool===ymd()?'已記下隔日娛樂冷卻券（點一下取消）':'晚睡了，記一張隔日娛樂冷卻券'}</button>
  </section>
  <section class="card"><h2 class="font-bold">FUNDAY ${lit(t)?'💡 本週亮燈':''}</h2>
   <div class="rounded-lg p-2 my-2 text-sm" style="background:#F1ECE4">${weekNeed()}</div><p class="text-sm my-2">連續 ${streak()} 週。<br><small>${[['課程',debt().c,'堂'],['自學',debt().s,'分']].map(([n,v,u])=>v>0?`${n}待補 ${v} ${u}`:v<0?`${n}預修 ${-v} ${u}`:`${n}無待補`).join('・')}</small> <button id="debtBtn" class="g text-xs">調整</button><br>累積課程 ${num(S.courseInit)+all.c}，自學 ${num(S.selfInit)+all.s}</p>
   <div class="grid grid-cols-5 gap-1 text-sm">${['課程','朗讀','驗收','會話','寫作'].map(x=>`<button class="g" data-eng="${x}">${x}+1</button>`).join('')}</div>
   ${[...eng].sort((a,b)=>b.ts-a.ts).slice(0,6).map(r=>`<div class="flex justify-between text-sm py-1 border-t mt-1"><span>${esc(r.date)} ${esc(r.tag)}</span><button data-undo="${esc(r.id)}">刪除</button></div>`).join('')}
  </section></div>`;
}

function dialog(html,save){
  const d=$('#dlg');
  d.innerHTML=`<form method="dialog" class="space-y-2">${html}<div class="flex gap-2 justify-end"><button class="g" value="x" formnovalidate>取消</button><button class="b" value="ok">儲存</button></div></form>`;
  d.onclose=()=>{if(d.returnValue==='ok'){save(Object.fromEntries(new FormData(d.firstChild)));render()}};
  d.returnValue='';d.showModal();
}
const field=(k,l,v,type='number')=>`<label class="block text-sm">${l}<input name="${k}" type="${type}" value="${esc(v)}" ${type==='number'?'step="1"':''} required></label>`;
const options=a=>a.map(x=>`<option>${x}</option>`).join('');

$('#add').onclick=()=>ledger.form('out');
$('#openSet').onclick=()=>{
  if(!path)return;
  const p=plan(),keys={fanInit:'追星小金庫初始餘額（勿重複包含本週在此補打的獎金）',courseInit:'FUNDAY 初始累積課程堂數',selfInit:'FUNDAY 初始累積自學分數',streakInit:'本週以前已連續週數',classTotal:'英文課總剩餘期數（含已在本系統轉出的）',wCourse:'每週課程目標',wSelf:'每週自學目標',...HKEYS};
  dialog(`<button type="button" id="openBk" class="g w-full">備份與還原</button><b>初始值與目標</b>${Object.entries(keys).map(([k,l])=>field(k,l,S[k])).join('')}${field('salaryStart','薪水自動入帳開始月份',S.salaryStart,'month')}<b>每月分配</b>${field('from','從哪個月生效',ymd().slice(0,7),'month')}${Object.entries(PLAN_L).map(([k,l])=>field(k,l,p[k])).join('')}`,f=>{
    const next={...S,plans:{...S.plans}};
    Object.keys(keys).forEach(k=>next[k]=num(f[k]));
    if(next.streakInit!==S.streakInit||!S.streakWeek)next.streakWeek=ymd(monday());
    next.salaryStart=f.salaryStart;
    // 改目標只從本週起生效，之前的週次照舊目標計算
    if(next.wCourse!==S.wCourse||next.wSelf!==S.wSelf)next.fTargets={'0000':[S.wCourse,S.wSelf],...S.fTargets,[ymd(monday())]:[next.wCourse,next.wSelf]};
    next.plans[f.from]=Object.fromEntries(Object.keys(PLAN).map(k=>[k,num(f[k])]));
    S=next;set('habits','settings',next);
  });
};
// 備份與還原放在設定裡，用第二個視窗顯示
function openBackup(){
  $('#dlg').close('x');
  const d=document.createElement('dialog');
  d.innerHTML='<div></div><button class="g w-full mt-3">關閉</button>';
  document.body.append(d);backup.render(d.firstChild);
  d.lastChild.onclick=()=>d.close();d.onclose=()=>d.remove();d.showModal();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b){ // 點卡片任一處＝切換今天完成
    const card=e.target.closest('[data-card]');
    if(card){const i=(new Date().getDay()+6)%7,id=card.dataset.card;habit(id,i,wk()[id]?.[i]?0:1)}
    return;
  }
  const d=b.dataset,today=(new Date().getDay()+6)%7;
  if(d.tab){tab=d.tab;render()}
  if(d.h)habit(d.h,d.i,d.h==='water'?(wk().water?.[d.i]>=2000?0:2000):(wk()[d.h]?.[d.i]?0:1));
  if(d.ml)water(today,d.ml);
  if(b.id==='openBk')openBackup();
  if(b.id==='debtBtn')editDebt();
  if(b.id==='cool'){const k=ymd(monday());set('habit_logs',k,{...wk(),cool:wk().cool===ymd()?'':ymd()})}
  if(d.eng){const id=crypto.randomUUID();set('english_logs',id,{date:ymd(),ts:Date.now(),tag:d.eng,course:d.eng==='課程'?1:0,self:d.eng==='課程'?0:1})}
  if(d.undo&&confirm('刪除這筆打卡？'))del('english_logs',d.undo);
});

function badge(){
  const n=Object.values(pending).reduce((a,b)=>a+b,0);
  $('#sync').textContent=!navigator.onLine?`離線暫存中（待同步 ${n}）`:n?`待同步 ${n} 筆`:path?'線上已同步':'尚未登入';
}
addEventListener('online',badge);addEventListener('offline',badge);
const fresh=new Set();
function watch(col,apply){
  onSnapshot(collection(db,path,col),{includeMetadataChanges:true},s=>{
    pending[col]=s.docs.filter(d=>d.metadata.hasPendingWrites).length;
    apply(s.docs.map(d=>({...d.data(),id:d.id})));
    if(!s.metadata.fromCache){fresh.add(col);if(fresh.has('habits')&&fresh.has('daily_expenses'))ledger.autoSalary()}
    badge();render();
  },e=>alert('讀取失敗：'+e.code));
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
badge();
if(!config.apiKey){$('#err').textContent='請先在 firebase-config.js 填入專案設定。';$('#loginBtn').disabled=true}
else{
  const fb=initializeApp(config),auth=getAuth(fb);
  db=initializeFirestore(fb,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});
  $('#loginBtn').onclick=()=>signInWithPopup(auth,new GoogleAuthProvider()).catch(e=>$('#err').textContent='登入失敗：'+e.code);
  onAuthStateChanged(auth,u=>{
    if(!u||path)return;
    path=`artifacts/life-dashboard/users/${u.uid}`;$('#login').hidden=true;$('#app').hidden=false;
    ledger.init({S:()=>S,saveS:x=>{S=x;set('habits','settings',x)},exp:()=>exp,plan,set,del,dialog,esc,ymd,money,render});
    backup.start({watch,del,dialog,esc,ymd,list:c=>getDocs(collection(db,path,c)),doc:(c,id)=>doc(db,path,c,id),batch:()=>writeBatch(db),put:(id,x)=>setDoc(doc(db,path,'import_snapshots',id),x)});
    bingoUI.init({B:()=>bingo,save:x=>{bingo=x;set('habits','bingo',x)},logs:()=>logs,dialog,esc,ymd,money,render});
    watch('habits',a=>{S={...BASE,...a.find(x=>x.id==='settings')};bingo=a.find(x=>x.id==='bingo')||{}});
    watch('habit_logs',a=>logs=Object.fromEntries(a.map(x=>[x.id,x])));
    watch('english_logs',a=>eng=a);
    watch('daily_expenses',a=>exp=a.filter(x=>x.date));
    vault.start({watch,set,del,dialog,esc,ymd,money,fan:fanTotal,held:()=>ledger.reserve()+ledger.classDue(),exp:()=>exp,ref:(c,id)=>doc(db,path,c,id),batch:()=>writeBatch(db)});
  });
}
