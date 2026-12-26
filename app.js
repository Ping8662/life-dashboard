import {initializeApp} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,collection,doc,setDoc,deleteDoc,onSnapshot,writeBatch} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import config from "./firebase-config.js";
import * as vault from "./vault.js";

const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const num=v=>Number.isFinite(+v)?+v:0;
const ymd=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const monday=(d=new Date())=>{const x=new Date(d);x.setHours(12,0,0,0);x.setDate(x.getDate()-(x.getDay()+6)%7);return x};
const money=n=>'$'+Math.round(n).toLocaleString();
const HABITS=[['water','喝水 2,000cc',5,100],['english','英單複習',6,100],['book','看書',4,100],['move','運動',2,75]];
const PAY=['國泰 CUBE','中信 UniOpen','中信 LINE Pay','玉山 Unicard','現金'];
const IN_CATS=['獎金','兼職','投資','禮金','退款','其他'];
const isIn=e=>e.type==='income';
const isOut=e=>!e.type; // 領錢（withdraw）不算收入也不算支出
const CATS=['餐飲','交通','日用','班級','禮物','醫療','五月天','旅遊','奉獻','其他'];
const PLAN={salary:53000,dca:30000,low:3000,class:5400,fan:2000};
const PLAN_L={salary:'薪水',dca:'定期定額保留',low:'低接保留',class:'英文課',fan:'追星底薪'};
const BASE={fanInit:0,courseInit:0,selfInit:0,streakInit:0,streakWeek:'',wCourse:8,wSelf:24,plans:{}};
let S={...BASE},logs={},eng=[],exp=[],tab='today',db,path,pending={};

const set=(col,id,data)=>setDoc(doc(db,path,col,id),col==='daily_expenses'?{ts:Date.now(),...data}:data).catch(e=>alert('寫入失敗：'+e.code));
const del=(col,id)=>deleteDoc(doc(db,path,col,id)).catch(e=>alert('刪除失敗：'+e.code));
const wk=(k=ymd(monday()))=>logs[k]||{};
const plan=()=>{const m=ymd().slice(0,7),k=Object.keys(S.plans||{}).filter(x=>x<=m).sort().pop();return {...PLAN,...(S.plans||{})[k]}};
const count=(w,id)=>Object.values(w[id]||{}).filter(v=>id==='water'?v>=2000:v).length;
const bonuses=()=>Object.values(logs).flatMap(w=>Object.values(w.paid||{}));
const fanTotal=()=>num(S.fanInit)+bonuses().reduce((a,b)=>a+num(b.a),0)+exp.filter(e=>e.fan).reduce((a,e)=>a+(isIn(e)?1:-1)*num(e.amount),0);
function budgetLeft(){
  const p=plan(),m=ymd().slice(0,7);
  return p.salary-p.dca-p.low-p.class-p.fan
   -exp.filter(e=>isOut(e)&&!e.fan&&e.date?.startsWith(m)).reduce((a,e)=>a+num(e.amount),0)
   +exp.filter(e=>isIn(e)&&e.budget&&e.date?.startsWith(m)).reduce((a,e)=>a+num(e.amount),0)
   -bonuses().filter(b=>b.d?.startsWith(m)).reduce((a,b)=>a+num(b.a),0);
}
const sums=a=>a.reduce((t,r)=>({c:t.c+num(r.course),s:t.s+num(r.self)}),{c:0,s:0});
function weekSum(mon){const end=new Date(mon);end.setDate(end.getDate()+6);return sums(eng.filter(r=>r.date>=ymd(mon)&&r.date<=ymd(end)))}
const lit=t=>t.c>=S.wCourse&&t.s>=S.wSelf;
function streak(){
  let d=monday(),n=lit(weekSum(d))?1:0;
  for(let i=0;i<520;i++){
    d.setDate(d.getDate()-7);
    if(S.streakWeek&&ymd(d)<S.streakWeek)return n+num(S.streakInit);
    if(!lit(weekSum(d)))break; n++;
  }
  return n;
}

function habit(id,day,value){
  const key=ymd(monday()),w=structuredClone(wk(key));
  (w[id]??={})[day]=value; w.paid??={};
  const h=HABITS.find(x=>x[0]===id);
  if(count(w,id)>=h[2]) w.paid[id]??={d:ymd(),a:h[3]}; else delete w.paid[id];
  logs[key]=w; set('habit_logs',key,w); render();
}

function render(){
  if(!path)return;
  document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
  $('#add').hidden=tab==='vault'||tab==='growth';
  const app=$('#app');
  if(tab==='ledger'){
    const m=ymd().slice(0,7),month=exp.filter(e=>e.date.startsWith(m)),total=f=>money(month.filter(f).reduce((a,e)=>a+num(e.amount),0));
    app.innerHTML=`<div class="card mb-3 grid grid-cols-2"><div><small>本月收入</small><div class="text-xl font-bold">${total(isIn)}</div></div><div class="stub pl-4"><small>本月支出</small><div class="text-xl font-bold">${total(isOut)}</div></div></div>
    <div class="grid grid-cols-2 gap-2 mb-3"><button id="addIn" class="g">＋ 記收入</button><button id="addCash" class="g">記領錢</button></div>
    <div class="card"><h2 class="font-bold mb-2">最近的收支</h2>${[...exp].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,30).map(e=>`<div class="flex justify-between gap-2 py-2 border-b text-sm"><span>${esc(e.date.slice(5))} ${esc(e.cat)} ${esc(e.note)}<br><small>${esc(e.pay)}${e.fan?'（追星）':''}${e.budget?'（加入生活預算）':''}</small></span><span>${isIn(e)?'＋':isOut(e)?'－':''}${money(e.amount)} <button class="g" data-del="${esc(e.id)}">刪除</button></span></div>`).join('')||'還沒有收支紀錄。'}</div>`;return;
  }
  if(tab==='vault'){vault.render(app);return}
  if(tab!=='today'){app.innerHTML=`<div class="card">圖表與備份還原會在第 4 階段加入。</div>`;return}
  const w=wk(),today=(new Date().getDay()+6)%7,left=budgetLeft(),t=weekSum(monday()),all=sums(eng);
  const todo=HABITS.filter(([id,,n])=>count(w,id)<n&&!(id==='water'?w.water?.[today]>=2000:w[id]?.[today])).map(h=>h[1]);
  const ml=num(w.water?.[today]);
  app.innerHTML=`
  <div class="card grid grid-cols-2 !p-0 mb-3"><div class="p-4"><small>本月生活預算剩餘</small><div class="text-2xl font-bold ${left<0?'text-red-700':''}">${money(left)}</div></div><div class="p-4 stub"><small>追星小金庫</small><div class="text-2xl font-bold">${money(fanTotal())}</div></div></div>
  ${new Date().getHours()>=20&&todo.length?`<p class="card mb-3 text-sm">今天還沒做：${todo.join('、')}</p>`:''}
  <div class="grid lg:grid-cols-2 gap-3 items-start">
  <section class="card"><h2 class="font-bold">本週習慣</h2>
   <div class="flex gap-2 my-2 items-center text-sm"><span class="grow">今天喝水 ${ml}cc</span>${[250,500,-250].map(v=>`<button class="g" data-ml="${v}">${v>0?'+':''}${v}</button>`).join('')}</div>
   ${HABITS.map(([id,name,n,a])=>`<div class="py-2 border-t"><div class="flex justify-between text-sm"><span>${name}</span><span>${count(w,id)}/${n}　${w.paid?.[id]?'已領':'達標'} $${a}</span></div><div class="grid grid-cols-7 gap-1 mt-1">${[...'一二三四五六日'].map((d,i)=>`<button class="g !px-0 ${(id==='water'?w.water?.[i]>=2000:w[id]?.[i])?'on':''}" data-h="${id}" data-i="${i}" ${i>today?'disabled style="opacity:.35"':''}>${d}</button>`).join('')}</div></div>`).join('')}
   <button id="cool" class="g w-full mt-2 ${w.cool===ymd()?'on':''}">${w.cool===ymd()?'已記下隔日娛樂冷卻券（點一下取消）':'晚睡了，記一張隔日娛樂冷卻券'}</button>
  </section>
  <section class="card"><h2 class="font-bold">FUNDAY ${lit(t)?'💡 本週亮燈':''}</h2>
   <p class="text-sm my-2">本週課程 ${t.c}/${S.wCourse} 堂，自學 ${t.s}/${S.wSelf} 分<br>連續 ${streak()} 週。累積課程 ${num(S.courseInit)+all.c}，自學 ${num(S.selfInit)+all.s}</p>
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

$('#add').onclick=()=>dialog(`<b>記一筆支出</b>${field('amount','金額','')}${field('date','日期',ymd(),'date')}<select name="cat">${options(CATS)}</select><select name="pay">${options(PAY)}</select><input name="note" placeholder="備註（可不填）"><label class="text-sm"><input type="checkbox" name="fan"> 從追星小金庫扣</label>`,f=>{
  if(num(f.amount)<=0)return alert('金額要大於 0');
  const id=crypto.randomUUID();set('daily_expenses',id,{...f,amount:num(f.amount),fan:!!f.fan});
});
function addIncome(){
  dialog(`<b>記一筆收入</b>${field('amount','金額','')}${field('date','日期',ymd(),'date')}<label class="block text-sm">類別<select name="cat">${options(IN_CATS)}</select></label><label class="block text-sm">存入<select name="pay">${options(['中國信託','國泰','玉山','現金'])}</select></label><label class="block text-sm">用途<select name="to"><option value="">只記錄（存起來）</option><option value="budget">加進本月生活預算</option><option value="fan">存進追星小金庫</option></select></label><input name="note" placeholder="備註（可不填）">`,({to,...f})=>{
    if(num(f.amount)<=0)return alert('金額要大於 0');
    set('daily_expenses',crypto.randomUUID(),{...f,type:'income',amount:num(f.amount),budget:to==='budget',fan:to==='fan'});
  });
}
function addCash(){
  dialog(`<b>記一筆領錢</b>${field('amount','金額','')}${field('date','日期',ymd(),'date')}<label class="block text-sm">從哪個帳戶領<select name="pay">${options(['中國信託','國泰','玉山'])}</select></label>`,f=>{
    if(num(f.amount)<=0)return alert('金額要大於 0');
    set('daily_expenses',crypto.randomUUID(),{...f,type:'withdraw',cat:'領錢',note:'',amount:num(f.amount),fan:false});
  });
}
$('#openSet').onclick=()=>{
  if(!path)return;
  const p=plan(),keys={fanInit:'追星小金庫初始餘額（勿重複包含本週在此補打的獎金）',courseInit:'FUNDAY 初始累積課程堂數',selfInit:'FUNDAY 初始累積自學分數',streakInit:'本週以前已連續週數',wCourse:'每週課程目標',wSelf:'每週自學目標'};
  dialog(`<b>初始值與目標</b>${Object.entries(keys).map(([k,l])=>field(k,l,S[k])).join('')}<b>每月分配</b>${field('from','從哪個月生效',ymd().slice(0,7),'month')}${Object.entries(PLAN_L).map(([k,l])=>field(k,l,p[k])).join('')}`,f=>{
    const next={...S,plans:{...S.plans}};
    Object.keys(keys).forEach(k=>next[k]=num(f[k]));
    if(next.streakInit!==S.streakInit||!S.streakWeek)next.streakWeek=ymd(monday());
    next.plans[f.from]=Object.fromEntries(Object.keys(PLAN).map(k=>[k,num(f[k])]));
    S=next;set('habits','settings',next);
  });
};
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset,today=(new Date().getDay()+6)%7;
  if(d.tab){tab=d.tab;render()}
  if(b.id==='addIn')addIncome();
  if(b.id==='addCash')addCash();
  if(d.h)habit(d.h,d.i,d.h==='water'?(wk().water?.[d.i]>=2000?0:2000):(wk()[d.h]?.[d.i]?0:1));
  if(d.ml)habit('water',today,Math.max(0,num(wk().water?.[today])+num(d.ml)));
  if(b.id==='cool'){const k=ymd(monday());set('habit_logs',k,{...wk(),cool:wk().cool===ymd()?'':ymd()})}
  if(d.eng){const id=crypto.randomUUID();set('english_logs',id,{date:ymd(),ts:Date.now(),tag:d.eng,course:d.eng==='課程'?1:0,self:d.eng==='課程'?0:1})}
  if(d.undo&&confirm('刪除這筆打卡？'))del('english_logs',d.undo);
  if(d.del&&confirm('刪除這筆紀錄？'))del('daily_expenses',d.del);
});

function badge(){
  const n=Object.values(pending).reduce((a,b)=>a+b,0);
  $('#sync').textContent=!navigator.onLine?`離線暫存中（待同步 ${n}）`:n?`待同步 ${n} 筆`:path?'線上已同步':'尚未登入';
}
addEventListener('online',badge);addEventListener('offline',badge);
function watch(col,apply){
  onSnapshot(collection(db,path,col),{includeMetadataChanges:true},s=>{
    pending[col]=s.docs.filter(d=>d.metadata.hasPendingWrites).length;
    apply(s.docs.map(d=>({...d.data(),id:d.id})));badge();render();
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
    watch('habits',a=>S={...BASE,...a.find(x=>x.id==='settings')});
    watch('habit_logs',a=>logs=Object.fromEntries(a.map(x=>[x.id,x])));
    watch('english_logs',a=>eng=a);
    watch('daily_expenses',a=>exp=a.filter(x=>x.date));
    vault.start({watch,set,del,dialog,esc,ymd,money,fan:fanTotal,exp:()=>exp,ref:(c,id)=>doc(db,path,c,id),batch:()=>writeBatch(db)});
  });
}
