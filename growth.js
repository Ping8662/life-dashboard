// 進度頁：日常／帳本／投資（只讀資料）
let charts=[],tab='day',range='month',fanIn=true,byYear=false,last;
const n=v=>Number.isFinite(+v)?+v:0,sum=a=>a.reduce((t,x)=>t+n(x),0);
const COLORS=['#7F9F89','#AD9382','#6F879A','#C9A227','#D98A6C','#857268','#CBC4B9'];
const mkey=back=>{const d=new Date(),x=new Date(d.getFullYear(),d.getMonth()-back,1);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}`};
const dm=x=>String(x.date||'').replaceAll('/','-');

export function render(el,a){
  last=[el,a];charts.forEach(c=>c.destroy());charts=[];
  const {esc,money}=a,jobs=[];
  const btn=(k,v,l,on)=>`<button class="g text-sm ${on?'on':''}" data-g="${k}" data-val="${v}">${l}</button>`;
  const card=(t,body)=>`<section class="card"><h2 class="mb-2">${t}</h2>${body}</section>`;
  const chart=(cfg,h=220)=>{const id='c'+jobs.length;jobs.push([id,cfg]);return `<div style="position:relative;height:${h}px"><canvas id="${id}"></canvas></div>`};
  const bar=(labels,sets,extra={})=>({type:'bar',data:{labels,datasets:sets},options:{animation:false,maintainAspectRatio:false,plugins:{legend:{display:sets.length>1}},...extra}});
  const tiles=list=>`<div class="grid grid-cols-3 gap-2 mb-3">${list.map(([l,v])=>`<div class="card !p-3"><small>${l}</small><div class="text-xl font-bold">${v}</div></div>`).join('')}</div>`;
  const grid=body=>`<div class="grid lg:grid-cols-2 gap-3 items-start">${body}</div>`;
  let html=`<div class="card !p-1 grid grid-cols-4 gap-1 mb-3">${[['day','日常'],['money','帳本'],['invest','投資'],['bingo','賓果']].map(([k,l])=>btn('tab',k,l,tab===k)).join('')}</div>`;

  if(tab==='bingo')html+=a.bingo();
  else if(tab==='day'){
    const wk=w=>`<div class="flex justify-between py-1 border-t text-sm"><span>${esc(w.week)} 起</span><span>課程 ${w.c}・自學 ${w.s} ${w.lit?'<b class="rounded px-1 on">亮燈</b>':''}</span></div>`;
    html+=grid(`<div>${a.daily}</div><div class="space-y-3">${card('每週達標率',a.weeks.length?chart(bar(a.weeks.map(w=>w.week.slice(5)),[{data:a.weeks.map(w=>w.rate),backgroundColor:'#7F9F89'}],{scales:{y:{beginAtZero:true,max:100}}})):'<small>開始打卡後顯示。</small>')}
    ${card('FUNDAY 週紀錄',a.funday.length?a.funday.slice(0,6).map(wk).join('')+(a.funday.length>6?`<details><summary class="text-sm">看更早的週次</summary>${a.funday.slice(6).map(wk).join('')}</details>`:''):'<small>還沒有打卡紀錄。</small>')}</div>`);
  }else if(tab==='money'){
    const keys=range==='month'?[mkey(0)]:range==='half'?[5,4,3,2,1,0].map(mkey):Array.from({length:new Date().getMonth()+1},(_,i)=>mkey(new Date().getMonth()-i));
    const all=a.exp.filter(x=>!x.type||x.type==='fixed'),inR=all.filter(x=>keys.includes(dm(x).slice(0,7)));
    const shown=inR.filter(x=>fanIn||!x.fan),total=sum(shown.map(x=>x.amount));
    const months=new Set(shown.map(x=>dm(x).slice(0,7))).size||1;
    const group=list=>Object.entries(list.reduce((g,x)=>{const k=x.fan?'追星':x.cat||'其他';g[k]=(g[k]||0)+n(x.amount);return g},{})).sort((p,q)=>q[1]-p[1]);
    const rows=group(shown),budget=k=>n(a.cats.find(c=>c.name===k)?.budget);
    const over=rows.filter(([k,v])=>budget(k)&&v/months>budget(k)).length;
    let pie=rows.filter(r=>r[0]!=='其他').slice(0,6);const rest=total-sum(pie.map(r=>r[1]));if(rest>0)pie.push(['其他',rest]);
    // 建議：只看本月以前、有紀錄的月份（最多 6 個月）
    const full=[1,2,3,4,5,6].map(mkey).filter(m=>all.some(x=>dm(x).startsWith(m)));
    const tips=full.length<2?[]:a.cats.filter(c=>n(c.budget)).map(c=>[c.name,sum(all.filter(x=>!x.fan&&x.cat===c.name&&full.includes(dm(x).slice(0,7))).map(x=>x.amount))/full.length,n(c.budget)]).filter(([,avg,b])=>Math.abs(avg/b-1)>=.2);
    const line=([k,v])=>{const b=budget(k),avg=v/months;return `<tr class="border-t"><td class="py-1">${esc(k)}</td><td>${money(v)}</td><td>${money(avg)}</td><td>${b?money(b):'－'}</td><td class="${b&&avg>b?'text-red-700':''}">${b?(avg>b?'超 ':'剩 ')+money(Math.abs(b-avg)):'－'}</td></tr>`};
    const table=r=>`<table class="w-full text-sm"><tr style="color:#6F6861"><td>項目</td><td>花費</td><td>月平均</td><td>預算</td><td>差額</td></tr>${r.map(line).join('')}</table>`;
    const trend=range==='month'?[5,4,3,2,1,0].map(mkey):keys;
    const by=(m,f)=>sum(all.filter(x=>dm(x).startsWith(m)&&!!x.fan===f).map(x=>x.amount));
    html+=`<div class="flex flex-wrap gap-2 mb-3">${btn('range','month','本月',range==='month')}${btn('range','half','近 6 個月',range==='half')}${btn('range','year','今年',range==='year')}${btn('fan',fanIn?0:1,fanIn?'含追星 ✓':'不含追星',fanIn)}</div>`
    +tiles([['總支出',money(total)],['月平均',money(total/months)],['超支項目',over]])
    +grid(card('支出分布',total?`<div style="position:relative">${chart({type:'doughnut',data:{labels:pie.map(p=>p[0]),datasets:[{data:pie.map(p=>p[1]),backgroundColor:COLORS}]},options:{animation:false,maintainAspectRatio:false,cutout:'62%',plugins:{legend:{display:false}}}})}<div class="absolute inset-0 flex items-center justify-center pointer-events-none font-bold">${money(total)}</div></div>`+pie.map((p,i)=>`<div class="flex justify-between border-t py-1 text-sm"><span><i class="inline-block w-3 h-3 rounded-full mr-2" style="background:${COLORS[i]}"></i>${esc(p[0])}</span><span>${Math.round(p[1]/total*100)}%　${money(p[1])}</span></div>`).join(''):'<small>這段期間還沒有支出紀錄。</small>')
    +card('每月支出',chart(bar(trend.map(m=>m.slice(2)),[{label:'生活',data:trend.map(m=>by(m,false)),backgroundColor:'#7F9F89'},{label:'追星',data:trend.map(m=>by(m,true)),backgroundColor:'#AD9382'}],{scales:{x:{stacked:true},y:{stacked:true}}})))
    +card('項目排行',table(rows.slice(0,5))+(rows.length>5?`<details><summary class="text-sm">看全部</summary>${table(rows.slice(5))}</details>`:''))
    +card('調整建議',full.length<2?'<small>要有 2 個以上的完整月份紀錄才會提供。</small>':tips.map(([k,avg,b])=>`<p class="text-sm border-t py-1">${esc(k)}月平均 ${money(avg)}，目前預算 ${money(b)}</p>`).join('')||'<small>各項目和預算差距都在 20% 內。</small>'));
  }else{
    const s=a.stats(),year=String(new Date().getFullYear());
    const assets=s.assets,months=[11,10,9,8,7,6,5,4,3,2,1,0].map(mkey);
    const dKeys=byYear?[...new Set(s.dividends.map(d=>dm(d).slice(0,4)))].sort():months;
    const div=dKeys.map(k=>sum(s.dividends.filter(d=>dm(d).startsWith(k)).map(d=>d.netAmount)));
    html+=tiles([['持股總成本',money(s.cost)],['資金池合計',money(s.pools)],['今年股息',money(sum(s.dividends.filter(d=>dm(d).startsWith(year)).map(d=>d.netAmount)))]])
    +grid(card('資產分布',chart(bar(assets.map(x=>x[0]),[{data:assets.map(x=>Math.round(x[1])),backgroundColor:'#6F879A'}],{indexAxis:'y'}),Math.max(220,assets.length*28))+'<small>股票以持股成本計算，不是市值</small>')
    +`<div class="space-y-3">${card('股息',`<div class="flex gap-2 mb-2">${btn('year',0,'近 12 個月',!byYear)}${btn('year',1,'按年',byYear)}</div>`+chart(bar(dKeys.map(k=>byYear?k:k.slice(2)),[{data:div,backgroundColor:'#AD9382'}])))}
    ${card('每月定期定額投入',chart(bar(months.map(m=>m.slice(2)),[{data:months.map(m=>Math.round(sum(s.dca.filter(h=>dm(h).startsWith(m)).map(h=>h.shares*h.purchasePrice)))),backgroundColor:'#7F9F89'}]))+`<small>目前每月約定 ${money(s.plan)}</small>`)}</div>`);
  }
  el.innerHTML=html;
  if(window.Chart)jobs.forEach(([id,cfg])=>charts.push(new Chart(el.querySelector('#'+id),cfg)));
}
document.addEventListener('click',ev=>{
  const t=ev.target.closest('[data-g]');if(!t||!last)return;
  const {g,val}=t.dataset;
  if(g==='tab')tab=val;if(g==='range')range=val;if(g==='fan')fanIn=val==='1';if(g==='year')byYear=val==='1';
  render(...last);
});
