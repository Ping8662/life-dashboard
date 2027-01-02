// 2027 年度賓果（存在 habits/bingo，備份會一起匯出）
let C;export function init(ctx){C=ctx}
const Y='2027',PRIZE=200,FULL=1000;
// [名稱, 類型, 目標]  stamp=蓋章 count=數量 days=按日打卡 speak=自動計算
const DEF=[['看完十本書','count',10],['寫5張卡片','count',5],['每月跑5天','run',60],['五月天'],['學兩道拿手菜','count',2],
['開跑「觀世界」'],['讀完一次舊約'],['野餐'],['Funday升B1'],['健康檢查'],
['英文會話200天','speak',200],['一人小旅行'],['抱抱天父300天','days',300],['爬山'],['看日落'],
['辦活動'],['半馬'],['浮潛'],['多益考試'],['新嘗試'],
['學會練核心'],['中大獎'],['用英文聊天'],['Mr.Right❤️'],['整理房間並建檔']];
const LINES=[...[0,1,2,3,4].map(r=>['第'+(r+1)+'排',[0,1,2,3,4].map(c=>r*5+c)]),...[0,1,2,3,4].map(c=>['第'+(c+1)+'直行',[0,1,2,3,4].map(r=>r*5+c)]),['左斜線',[0,6,12,18,24]],['右斜線',[4,8,12,16,20]],['全部完成',[...Array(25).keys()]]];
// 依語詞斷行；自己改名時可用 / 指定換行位置
const BR=['看完/十本書','寫5張/卡片','每月/跑5天','學兩道/拿手菜','開跑/「觀世界」','讀完一次/舊約','Funday/升B1','英文會話/200天','一人/小旅行','抱抱天父/300天','學會/練核心','用英文/聊天','Mr.Right/❤️','整理房間/並建檔'];
const lines2=name=>(BR.find(b=>b.replace('/','')===name)||name).split('/').map(x=>`<span style="white-space:nowrap">${C.esc(x)}</span>`).join('<br>');
const B=()=>C.B();
function cell(i){
  const [name,type='stamp',goal=1]=DEF[i],x=B().cells?.[i]||{},c={...x,i,type,name:x.name||name,goal:x.goal||goal,days:x.days||[]};
  if(type==='speak')c.have=Object.entries(C.logs()).reduce((a,[k,w])=>a+Object.entries(w.speak||{}).filter(([d,v])=>{const t=new Date(k+'T12:00');t.setDate(t.getDate()+ +d);return v&&String(t.getFullYear())===Y}).length,0);
  else c.have=type==='count'?(x.count||0):type==='stamp'?(x.done?1:0):c.days.length;
  c.ok=c.have>=c.goal;return c;
}
const complete=ids=>ids.every(i=>cell(i).ok);
export const fanBonus=()=>C?Object.values(B().claims||{}).reduce((a,c)=>a+(c.pool?c.a:0),0):0;
const save=patch=>C.save({...B(),...patch});

export function html(){
  const cells=DEF.map((_,i)=>cell(i)),claims=B().claims||{},month=C.ymd().slice(0,7);
  const lines=LINES.filter(([,ids])=>ids.every(i=>cells[i].ok));
  const sub=c=>c.type==='stamp'?'':c.type==='run'?`本月${c.days.filter(d=>d.startsWith(month)).length}・${c.have}/${c.goal}`:`${c.have}/${c.goal}`;
  const prize=lines.filter(([k])=>!claims[k]).map(([k])=>`<div class="card mb-2 text-sm"><b>🎉 ${k}連線！獎金 ${C.money(k==='全部完成'?FULL:PRIZE)}</b><div class="flex gap-2 mt-2"><button class="b" data-bg="pool" data-id="${k}">入追星池</button><button class="g" data-bg="keep" data-id="${k}">自己留著</button></div></div>`).join('');
  return `${prize}<div class="card !p-2 max-w-xl"><h2 class="mb-2">${Y} 賓果　${cells.filter(c=>c.ok).length}/25・${lines.length} 線</h2>
  <div class="grid grid-cols-5 gap-1">${cells.map(c=>`<button class="g !p-1 flex flex-col items-center justify-center text-center ${c.ok?'on':''}" style="aspect-ratio:1;font-size:.68rem;line-height:1.3;${c.i===12?'border:2px solid #857268':''}" data-bg="cell" data-id="${c.i}">${c.ok?'<span style="font-size:1.1rem">🦦</span>':''}<span>${lines2(c.name)}</span><small style="font-size:.62rem">${sub(c)}</small></button>`).join('')}</div></div>
  ${Object.entries(claims).map(([k,v])=>`<div class="flex justify-between text-sm border-t py-1 max-w-xl"><span>${C.esc(k)} ${C.money(v.a)}（${v.pool?'追星池':'自己留著'}）</span><button data-bg="undo" data-id="${C.esc(k)}">撤銷</button></div>`).join('')}`;
}
function edit(i){
  const c=cell(i),f=(k,l,v,t='text')=>`<label class="block text-sm">${l}<input name="${k}" type="${t}" value="${C.esc(v)}"></label>`;
  const check=(k,l,on)=>`<label class="block text-sm"><input type="checkbox" name="${k}" ${on?'checked':''}> ${l}</label>`;
  const body=c.type==='stamp'?check('done','已完成',c.done)+f('date','完成日期',c.done||C.ymd(),'date')
    :c.type==='count'?f('count',`目前數量（目標 ${c.goal}）`,c.have,'number')
    :c.type==='speak'?`<p class="text-sm">今日頁的英會話打卡自動累計：${c.have}/${c.goal} 天</p>`
    :f('date','日期',C.ymd(),'date')+check('did','這天有做到（取消勾選＝刪除）',true)+`<p class="text-sm">累計 ${c.have}/${c.goal} 天</p>`;
  C.dialog(`<b>${C.esc(c.name.replace('/',''))}</b>${body}${f('note','心得',c.note||'')}<details><summary class="text-sm">改這格的內容</summary>${f('name','名稱',c.name)}${c.type==='stamp'?'':f('goal','目標',c.goal,'number')}</details>`,v=>{
    const x={...(B().cells?.[i]||{}),name:v.name.trim()||c.name,note:v.note};
    if(v.goal)x.goal=Math.max(1,+v.goal||c.goal);
    if(c.type==='stamp')x.done=v.done?v.date||C.ymd():'';
    if(c.type==='count')x.count=Math.max(0,Math.floor(+v.count||0));
    if((c.type==='days'||c.type==='run')&&v.date.startsWith(Y)){const s=new Set(c.days);v.did?s.add(v.date):s.delete(v.date);x.days=[...s].sort()}
    else if(c.type==='days'||c.type==='run')alert(`只計算 ${Y} 年的日期`);
    save({cells:{...B().cells,[i]:x}});
  });
}
document.addEventListener('click',ev=>{
  const t=ev.target.closest('[data-bg]');if(!t||!C)return;
  const {bg,id}=t.dataset,claims={...B().claims};
  if(bg==='cell')return edit(+id);
  if(bg==='undo'){if(!confirm('撤銷這筆獎金？'))return;delete claims[id]}
  else claims[id]={a:id==='全部完成'?FULL:PRIZE,pool:bg==='pool',d:C.ymd()};
  save({claims});C.render();
});
