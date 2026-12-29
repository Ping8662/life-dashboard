// 支出記帳頁：小計算機、項目與支付按鈕、備註建議
const PAY=['國泰','中國信託','玉山','現金'];
// 舊紀錄裡的卡名歸到同一家銀行
const bankOf=p=>String(p||'').startsWith('國泰')?'國泰':String(p||'').startsWith('中')?'中國信託':String(p||'').startsWith('玉山')?'玉山':p;
const ICON={餐飲:'🍱',交通:'🚌',日用:'🧴',班級:'🏫',禮物:'🎁',醫療:'💊',五月天:'🎵',旅遊:'✈️',奉獻:'🍇',通信:'📱',電信:'📱',教育:'🎓',娛樂:'🎬',禮金:'🧧',其他:'📦'};

// 只處理數字與 + − × ÷，先乘除後加減；結尾多的符號忽略
export function calc(expr){
  const t=expr.replace(/[+−×÷.]+$/,'').match(/\d+(\.\d+)?|[+−×÷]/g);
  if(!t)return 0;
  const sum=[Number(t[0])];
  for(let i=1;i<t.length;i+=2){
    const v=Number(t[i+1]);
    if(t[i]==='×')sum[sum.length-1]*=v;else if(t[i]==='÷')sum[sum.length-1]/=v;else sum.push(t[i]==='−'?-v:v);
  }
  const r=Math.round(sum.reduce((a,b)=>a+b,0));return Number.isFinite(r)?r:0;
}

export function openPad(C,cats,old){
  const esc=C.esc,past=()=>C.exp().filter(e=>!e.type).sort((a,b)=>(b.ts||0)-(a.ts||0));
  const lastPay=c=>bankOf(past().find(e=>e.cat===c)?.pay)||PAY[0];
  const first=old?.cat||cats[0]?.name||'其他';
  const s={cat:first,pay:bankOf(old?.pay)||lastPay(first),fan:!!old?.fan,note:old?.note||'',date:old?.date||C.ymd(),expr:old?String(old.amount):''};
  const d=document.createElement('dialog');d.id='kp';
  d.style.cssText='width:min(100vw,430px);max-height:100dvh;margin:auto';
  document.body.append(d);
  const btn=(k,v,label,on,extra='')=>`<button class="g !px-1 ${on?'on':''}" style="${extra}" data-k="${k}" data-val="${esc(v)}">${label}</button>`;
  const amount=()=>{d.querySelector('#kx').textContent=s.expr||'0';d.querySelector('#kt').textContent=C.money(calc(s.expr))};
  function draw(){
    const names=cats.map(c=>c.name);if(!names.includes(s.cat))names.push(s.cat);
    const seen=new Set(),tips=past().filter(e=>e.cat===s.cat&&e.note&&!seen.has(e.note)&&seen.add(e.note)).slice(0,3);
    d.innerHTML=`<div class="flex justify-between items-center mb-2">${btn('close','','✕')}<b>${old?'修改支出':'支出'}</b><input id="kd" type="date" value="${s.date}" style="width:auto"></div>
    <div class="rounded-2xl p-3 text-right mb-2 num" style="background:#E5DBCE"><div id="kx" class="break-all"></div><div id="kt" class="text-4xl font-bold"></div></div>
    <div class="grid grid-cols-4 gap-1 overflow-y-auto" style="max-height:8rem">${names.map(x=>btn('cat',x,`${ICON[x]||'🏷️'} ${esc(x)}`,x===s.cat,`height:2.5rem;white-space:nowrap;overflow:hidden;font-size:${x.length>3?'.65rem':x.length>2?'.72rem':'.85rem'}`)).join('')}</div>
    <div class="grid grid-cols-3 gap-1 mt-2 text-sm">${PAY.map(p=>btn('pay',p,p==='中國信託'?'中信':p,p===s.pay,'height:2.5rem')).join('')}${btn('fan','','追星金庫扣',s.fan,'height:2.5rem;grid-column:span 2')}</div>
    <input id="kn" class="mt-2" placeholder="備註（可不填）" value="${esc(s.note)}">
    <div class="flex flex-wrap gap-1 mt-1 text-xs">${tips.map(e=>btn('tip',e.id,esc(e.note))).join('')}</div>
    <div class="grid grid-cols-4 gap-1 mt-2 num text-2xl">${['7','8','9','÷','4','5','6','×','1','2','3','−','.','0','⌫','+'].map(k=>btn('key',k,k,false,/[÷×−+]/.test(k)?'background:#EFEBE2':'')).join('')}</div>
    <div class="grid grid-cols-3 gap-1 mt-2">${old?'<i></i>':btn('again','','再記一筆')}<button class="b col-span-2" data-k="done">完成</button></div>`;
    amount();
  }
  function press(k){
    const op=/[+−×÷]/;
    if(k==='⌫')s.expr=s.expr.slice(0,-1);
    else if(op.test(k)){if(s.expr)s.expr=s.expr.replace(/[+−×÷.]$/,'')+k}
    else if(k==='.'){if(!/\.\d*$/.test(s.expr))s.expr+=/\d$/.test(s.expr)?'.':'0.'}
    else if(s.expr.length<40)s.expr+=k;
    amount();
  }
  function save(again){
    const total=calc(s.expr);if(total<=0)return alert('金額要大於 0');
    const {id,...rest}=old||{};
    C.set('daily_expenses',id||crypto.randomUUID(),{...rest,cat:s.cat,pay:s.pay,fan:s.fan,note:s.note.trim(),date:s.date||C.ymd(),amount:total});
    if(!again)return d.close();
    s.expr='';s.note='';setTimeout(draw,50);
  }
  d.onclick=ev=>{
    const b=ev.target.closest('[data-k]');if(!b)return;
    ev.stopPropagation();
    const {k,val}=b.dataset;
    if(k==='key')return press(val);
    if(k==='close')return d.close();
    if(k==='done'||k==='again')return save(k==='again');
    if(k==='cat'){s.cat=val;s.pay=lastPay(val)}
    if(k==='pay')s.pay=val;
    if(k==='fan')s.fan=!s.fan;
    if(k==='tip'){const e=past().find(e=>e.id===val);if(e){s.note=e.note;s.pay=bankOf(e.pay)}}
    draw();
  };
  d.oninput=ev=>{if(ev.target.id==='kn')s.note=ev.target.value;if(ev.target.id==='kd')s.date=ev.target.value};
  // 電腦可直接用鍵盤
  d.onkeydown=ev=>{
    if(ev.target.tagName==='INPUT')return;
    const k={'*':'×','/':'÷','-':'−',Backspace:'⌫'}[ev.key]||ev.key;
    if(/^[\d.+×÷−⌫]$/.test(k)){ev.preventDefault();press(k)}else if(ev.key==='Enter'){ev.preventDefault();save(false)}
  };
  d.onclose=()=>d.remove();
  draw();d.showModal();d.focus();
}
