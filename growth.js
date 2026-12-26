// 進度頁：資產分布、股息、習慣達標率、FUNDAY 週紀錄（只讀資料）
let charts=[];
export function render(el,{stats,weeks,funday,esc,money}){
  charts.forEach(c=>c.destroy());charts=[];
  const {assets,dividends}=stats();
  const now=new Date(),months=Array.from({length:12},(_,i)=>{const d=new Date(now.getFullYear(),now.getMonth()-11+i,1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`});
  const div=months.map(m=>dividends.filter(d=>String(d.date).replaceAll('/','-').startsWith(m)).reduce((a,d)=>a+(+d.netAmount||0),0));
  const card=(t,body,note='')=>`<section class="card"><h2 class="mb-2">${t}</h2>${body}${note?`<small>${note}</small>`:''}</section>`;
  const canvas=id=>`<div style="position:relative;height:240px"><canvas id="${id}"></canvas></div>`;
  el.insertAdjacentHTML('beforeend',`<div class="grid lg:grid-cols-2 gap-3 items-start mt-3">
  ${card('資產分布',canvas('cAsset'),'股票以持股成本計算，不是市值')}
  ${card('股息（近 12 個月）',canvas('cDiv'),'合計 '+money(div.reduce((a,b)=>a+b,0)))}
  ${card('每週習慣達標率',weeks.length?canvas('cHabit'):'<small>開始打卡後顯示。</small>')}
  ${card('FUNDAY 週紀錄',funday.length?funday.map(w=>`<div class="flex justify-between py-1 border-t text-sm"><span>${esc(w.week)} 起</span><span>課程 ${w.c} 堂・自學 ${w.s} 分 ${w.lit?'<b class="rounded px-1 on">亮燈</b>':''}</span></div>`).join(''):'<small>還沒有打卡紀錄。</small>')}</div>`);
  if(!window.Chart)return;
  const bar=(id,labels,data,color,max)=>{const c=el.querySelector('#'+id);if(c)charts.push(new Chart(c,{type:'bar',data:{labels,datasets:[{data,backgroundColor:color,borderRadius:6}]},options:{animation:false,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,max}}}}))};
  bar('cAsset',assets.map(a=>a[0]),assets.map(a=>Math.round(a[1])),'#6F879A');
  bar('cDiv',months.map(m=>m.slice(2)),div,'#AD9382');
  bar('cHabit',weeks.map(w=>w.week.slice(5)),weeks.map(w=>w.rate),'#7F9F89',100);
}
