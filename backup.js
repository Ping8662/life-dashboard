// 全站備份、匯入、還原點
let C,snaps=[];
const COLS=['habits','habit_logs','english_logs','daily_expenses','holdings','dividends','dca_settings','fund_transactions','withheld_expenses','bank_balances','pools','drafts'];
const NAME=['設定','習慣','FUNDAY','收支','持股','股息','定期定額','資金流水','預扣','銀行對帳','資金池','草稿'];
export function start(ctx){C=ctx;C.watch('import_snapshots',a=>snaps=a)}

async function collect(){
  const data={};
  for(const c of COLS)data[c]=(await C.list(c)).docs.map(d=>({...d.data(),id:d.id}));
  return {app:'life-dashboard',version:1,exportedAt:new Date().toISOString(),data};
}
function download(obj,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:'application/json'}));a.download=name;a.click();
}
// 還原點分段存放，避免超過單一文件大小上限；保留最近 3 份
async function snapshot(){
  const text=JSON.stringify(await collect()),group=Date.now(),size=200000,total=Math.ceil(text.length/size);
  for(let i=0;i<total;i++)await C.put(`${group}-${i}`,{group,i,total,text:text.slice(i*size,(i+1)*size)});
  groups().filter(g=>g!==group).slice(2).forEach(g=>snaps.filter(s=>s.group===g).forEach(s=>C.del('import_snapshots',s.id)));
}
const groups=()=>[...new Set(snaps.map(s=>s.group))].sort((a,b)=>b-a);

async function apply(backup,wipe){
  if(!navigator.onLine)return alert('請連線後再匯入');
  try{
    await snapshot();
    const writes=[];
    for(const c of COLS){
      const rows=backup.data[c];if(!Array.isArray(rows))continue; // 備份沒有的類別保持原狀
      const keep=new Set();
      rows.forEach(({id,...x})=>{if(!id)return;keep.add(id);writes.push(b=>b.set(C.doc(c,id),x))});
      if(wipe)(await C.list(c)).docs.filter(d=>!keep.has(d.id)).forEach(d=>writes.push(b=>b.delete(C.doc(c,d.id))));
    }
    for(let i=0;i<writes.length;i+=400){const b=C.batch();writes.slice(i,i+400).forEach(w=>w(b));await b.commit()}
    alert('匯入完成');
  }catch(e){alert('匯入失敗：'+(e.code||e.message))}
}
async function preview(j){
  if(j?.fundsPool)return alert('這是舊版小金庫備份，請到「金庫」最下方匯入');
  if(j?.app!=='life-dashboard'||!j.data)return alert('這不是生活儀表板的備份檔');
  const now=(await collect()).data;
  const rows=COLS.map((c,i)=>{
    const a=j.data[c];if(!Array.isArray(a))return '';
    const d=a.map(x=>x.date||(c==='habit_logs'?x.id:'')).filter(Boolean).sort();
    return `<li>${NAME[i]}：${a.length} 筆${d.length?`（${C.esc(d[0])}～${C.esc(d.at(-1))}）`:''}，重複 ${a.filter(x=>now[c].some(y=>y.id===x.id)).length}</li>`;
  }).join('');
  C.dialog(`<b>匯入預覽</b><p class="text-sm">備份時間：${C.esc(new Date(j.exportedAt).toLocaleString('zh-TW'))}</p><ul class="text-sm">${rows}</ul><label class="block text-sm">方式<select name="mode"><option value="merge">合併（保留現有資料，重複以備份為準）</option><option value="wipe">覆蓋（刪除備份裡沒有的資料）</option></select></label><p class="text-sm">匯入前會自動建立還原點。</p>`,f=>apply(j,f.mode==='wipe'));
}
export function render(el){
  el.insertAdjacentHTML('beforeend',`<div class="card max-w-md mt-3"><h2 class="mb-2">備份與匯入</h2><button class="b w-full mb-2" id="bkOut">下載完整備份</button><label class="block text-sm">匯入備份檔<input type="file" id="bkIn" accept=".json"></label>
  <h2 class="mt-3">還原點</h2>${groups().map(g=>`<div class="flex justify-between items-center py-1 border-t text-sm"><span>${new Date(g).toLocaleString('zh-TW')}</span><button class="g" data-snap="${g}">還原</button></div>`).join('')||'<small>匯入時會自動建立。</small>'}</div>`);
  el.querySelector('#bkOut').onclick=async()=>download(await collect(),`生活儀表板備份_${C.ymd()}.json`);
  el.querySelector('#bkIn').onchange=ev=>ev.target.files[0]?.text().then(t=>preview(JSON.parse(t))).catch(()=>alert('檔案讀不出來'));
  el.querySelectorAll('[data-snap]').forEach(b=>b.onclick=()=>{
    const parts=snaps.filter(s=>s.group===+b.dataset.snap).sort((x,y)=>x.i-y.i);
    if(parts.length!==parts[0]?.total)return alert('這個還原點不完整');
    if(confirm('把全部資料還原到這個時間點？目前資料會先另存一個還原點'))apply(JSON.parse(parts.map(p=>p.text).join('')),true);
  });
}
