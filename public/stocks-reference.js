import {mountUsEtfs} from './us-etfs.js?v=sbi-v-20261130-v1';
import {historyComparison,historyCoverageMarkup} from './high-history.js?v=sbi-v-20261130-v1';
import {highCondition,conditionMarkup} from './high-condition.js?v=selected-period-20261122-v2';
import {updateHeaderDate} from './common-header.js?v=sbi-v-20261130-v1';
import {readSnapshot,restoreSnapshot,updateSnapshot,prefetchOtherPages} from './shared-data.js?v=six-pages-20261119-v1';
import {stockGraph as graph} from './stock-chart.js?v=six-pages-20261119-v1';
import {analystPanel} from './analyst-panel.js?v=sbi-v-20261130-v1';
import {stockAlerts} from './stock-alerts.js?v=sbi-v-20261130-v1';
import {valuePair,watchValuePairs} from './value-pair.js?v=green-arrow-20261008';
import {PERIODS,chartPoints,nyDate,sectionOld,periodHigh} from './stocks-logic.js?v=six-pages-20261119-v1';
const japanese=document.body.dataset.stockMarket==='japan',snapshotName=japanese?'japan':'stocks',moneyUnit=japanese?'円':'USD',exchangeTimeZone=japanese?'Asia/Tokyo':'America/New_York';
const container=document.querySelector('#stocks'),status=document.querySelector('#status'),refresh=document.querySelector('#refresh');
const ranges=new Map();let data=null,offline=false,loading=false,etfs=null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(v,d=2)=>Number.isFinite(v)?v.toLocaleString('ja-JP',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const signed=v=>Number.isFinite(v)?`${v>0?'+':v<0?'−':''}${num(Math.abs(v))}`:'—';
const stamp=t=>Number.isFinite(Date.parse(t))?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(t))+' JST':'日時不明';
// Long names may wrap only between words, never leaving one character alone on the next line.
function titleBreaks(name){return esc(name).replace(/(グループ|ホールディングス|プラットフォームズ|エレクトロン|・)/g,(m)=>m==='・'?'・<wbr>':'<wbr>'+m);}
function priceIssue(s){return window.__morningHealthState?.issues?.find(i=>i.page===snapshotName&&i.item==='株価・グラフ'&&i.href.endsWith('#stock-'+s.symbol));}
function stale(p){return offline||sectionOld(p,data.generatedAt);}
function popupFeatures(screenInfo){
 const aw=Number(screenInfo.availWidth)||1280,ah=Number(screenInfo.availHeight)||800;
 const width=Math.min(520,Math.max(100,aw-48)),height=Math.min(560,Math.max(100,ah-120));
 const left=(Number(screenInfo.availLeft)||0)+Math.max(0,aw-width-24);
 const top=(Number(screenInfo.availTop)||0)+Math.max(0,ah-height-100);
 return `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes,noopener`;
}
function researchPanel(s){return `<div class="reference-action"><a class="minkabu-small" data-minkabu="${s.symbol}" href="${s.minkabuUrl||`https://us.minkabu.jp/stocks/${s.symbol}/researches#:~:text=${encodeURIComponent('目標株価')}`}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.name)}のみんかぶを小窓で開く" title="${esc(s.name)}のみんかぶを小窓で開く">みんかぶ</a><span class="popup-note" role="status"></span></div>`;}
function highPanels(s,period){
 const h=s.highs||{},p=s.price||{},history=historyComparison(s),price=p.value,selected=periodHigh(p,period),label=PERIODS.find(([key])=>key===period)?.[1]||'6カ月';
 return '<div class="stock-highs">'+[['period',label+'最高値'],['allTime',h.allTime?.complete?'上場来最高値':'取得期間内最高値']].map(([key,title])=>{
  const item=key==='period'?selected:h[key]||{},source=key==='period'?p:h;
  const validDate=[p,source].every(s=>Number.isFinite(Date.parse(s.lastSuccess))&&Date.parse(s.lastSuccess)<=Date.now()+60000);
  const condition=highCondition(price,item.value,{reference:stale(p)||!!priceIssue(s)||stale(source),label:title,available:validDate&&(key==='period'||history.valid)});
  const ratio=key==='allTime'?history.ratio:Number.isFinite(price)&&Number.isFinite(item.value)&&item.value>0?price/item.value*100:null,drop=ratio===null?null:ratio-100;
  const basis=key==='period'?(item.value==null?'期間内の高値データを取得待ち':(['1d','1w'].includes(period)?'通常取引の5分足高値':'通常取引の日足高値')+'<br>表示期間 '+esc(item.start)+'〜'+esc(item.end)):'通常取引の日足高値'+(!item.complete?'<br>取得済み期間内で比較':'');
  return `<section class="stock-high ${condition.hit?'high-reached':''}" data-high-kind="${key}" ${key==='period'?`data-high-period="${period}"`:''}><h3>${title}</h3>${key==='allTime'?historyCoverageMarkup(history):''}${conditionMarkup(condition)}<p class="high-caption">現在株価 / 最高値</p><p class="high-percent">${num(ratio,1)}<small>%</small></p><div class="high-meter" aria-hidden="true"><span style="width:${ratio===null?0:Math.max(0,Math.min(100,ratio))}%"></span></div><p class="high-price">最高値 <strong>${num(item.value)}</strong> ${moneyUnit}</p><p class="high-drop">最高値から ${signed(drop)}%</p><p class="source-note">記録日 ${esc(item.date||'—')}<br>${item.value==null?'':stale(source)?'前回保存値 · ':''}${item.value!=null?'取得 '+stamp(source.lastSuccess)+'<br>':''}${basis}</p></section>`;
 }).join('')+'<p class="source-note high-basis">Yahoo Finance · 上段はグラフの期間切り替えと連動<br>履歴の取得範囲 '+esc(h.historyStart||'—')+'〜'+esc(h.asOfDate||'—')+'</p></div>';
}

function alertState(s,period=ranges.get(s.symbol)||'6m'){
 return stockAlerts(s,period,{generatedAt:data.generatedAt,offline:offline||!!priceIssue(s)});
}
function hitText(hit){return (hit.reference?'保存値 · ':'')+hit.label+'最高値の'+hit.threshold+'％未満（表示値'+num(hit.ratio,1)+'％）';}
function alertNotice(s,state){
 if(!state.hits.length)return state.reasons.length?'<p class="high-condition is-unknown">未確認：'+esc(state.reasons.join(' ／ '))+'</p>':'';
 const details=state.hits.map(hit=>hit.key==='allTime'
  ?'<span class="stock-alert-chip">'+esc(hitText(hit))+'</span>'
  :'<button type="button" data-symbol="'+esc(s.symbol)+'" data-alert-period="'+hit.key+'" aria-label="'+esc(hitText(hit))+'のグラフを表示">'+esc(hitText(hit))+' ↗</button>').join('');
 return '<div class="stock-alert-notice"><strong>'+ (state.reference?'保存値の比較 · ': '')+(state.active?'選択期間の指定条件に到達':state.unchecked.includes(state.period)?'選択期間は判定不可 · 他の比較は参考表示':'選択期間は条件外 · 他の比較は参考表示')+'</strong><p>'+(state.active?(state.reference?'表示中の取得日時の値を比較しています。現在の到達を保証するものではありません。':'選択中の期間の最高値が条件に該当しています。'):'上場来・取得期間内の高値は固定の比較です。別の期間のボタンを押すと、その期間の最高値・下落率・パネル色・一覧判定が一緒に切り替わります。')+'</p><div class="stock-alert-chips">'+details+'</div>'+(state.reasons.length?'<p>未確認：'+esc(state.reasons.join(' ／ '))+'</p>':'')+'</div>';
}
function renderStockOverview(){
 const overview=document.querySelector('#stock-overview');
 const states=(data?.stocks||[]).map(s=>({s,state:alertState(s)}));
 const reached=states.filter(({state})=>state.active),etf=etfs?.overview()||{items:[],reached:[],pending:[],references:[]},totalReached=reached.length+etf.reached.length;
 const pending=(data?states.filter(({state})=>state.unchecked.includes(state.period)||state.reference).length:(japanese?4:14))+etf.pending.length;
 const saved=reached.filter(({state})=>state.reference).length+etf.references.length;
 overview.classList.toggle('is-alert',totalReached>0);
 document.querySelector('#stock-alert-title').textContent=totalReached?(saved?'保存値を含む条件到達 · ':'🔴 指定条件に到達 · ')+totalReached+'銘柄':pending?'最新値・履歴が未確認 · 判定保留':'指定条件への到達なし';
 document.querySelector('#stock-alert-detail').textContent='各銘柄で選択中の期間の最高値を基準に、80％・70％・60％・50％未満（同値は含まない）を判定。パネル全体の黄色とこの一覧は選択期間だけに連動します。上場来・別期間の条件は個別の参考表示です。'+(saved?' '+saved+'銘柄は保存値の日時で比較。':'')+(pending?' '+pending+'銘柄は最新値または選択期間の履歴が未確認です。保存値の比較は日時を併記しています。':'');
 document.querySelector('#stock-alert-list').innerHTML=reached.map(({s,state})=>'<a class="stock-alert-summary" href="#stock-'+esc(s.symbol)+'" data-reference="'+state.reference+'"><strong>'+esc(s.name)+'（'+esc(s.displaySymbol||s.symbol)+'）</strong><span>'+state.hits.filter(hit=>hit.key===state.period).map(hit=>esc(hitText(hit))).join(' ／ ')+'</span><small>公表 '+esc(s.price?.sessionDate||s.price?.asOf||'日時未確認')+(state.reference?' ／ 保存値・現在未確認':'')+'</small></a>').join('')+etf.reached.map(({m,state,q})=>'<a class="stock-alert-summary" href="#metric-'+esc(m.id)+'" data-reference="'+!q.usable+'"><strong>'+esc(m.name)+'（米国ETF）</strong><span>'+esc(state.selected.text)+' ／ 下落率 '+num(state.selected.hit.ratio-100)+'％</span><small>公表 '+esc(m.asOf||'日時未確認')+(!q.usable?' ／ 保存値・現在未確認：'+esc(q.label||'最新値を確認できません'):'')+'</small></a>').join('')+(etf.references.length?'<p>'+etf.references.length+'銘柄の米国ETFは保存値の比較です。現在の価格は未確認です。</p>':'');
}

function tile(s){
  const p=s.price||{},j=s.japan||{},old=stale(p)||!!priceIssue(s),jold=stale(j),period=ranges.get(s.symbol)||'6m';
  const alerts=alertState(s,period);
  const dir=Number.isFinite(p.change)?p.change>0?'up':p.change<0?'down':'neutral':'neutral';
  const ratios=['per','pbr'].map(k=>{const r=j.ratios?.[k]||{};return `<div class="ratio"><dt>${k.toUpperCase()}（${r.basis||(k==='per'&&japanese?'会社予想':'実績')}）</dt><dd>${num(r.value)}<small>${Number.isFinite(r.value)?'倍':'公表値なし'}</small></dd><small>${jold?'前回保存値 · ':''}${r.availability==='unpublished'?'配信元で未公表':'公表 '+esc(r.sourceDate||'日時未掲載')}</small></div>`;}).join('');
  return `<article id="stock-${s.symbol}" class="stock-tile ${alerts.active?'stock-alert-active':''}" data-symbol="${s.symbol}" aria-label="${esc(s.name)}"><div class="tile-heading"><div><h2>${titleBreaks(s.name)}</h2><span class="ticker">${esc(s.displaySymbol||s.code||s.symbol)}${s.exchange?' · '+esc(s.exchange):''} · ${japanese?'日本株 / 円':'米国株 / USD'}</span></div><div class="tile-links"><a href="${esc(s.quoteUrl)}" target="_blank" rel="noopener noreferrer">Yahoo! 株価 ↗</a></div></div>${alertNotice(s,alerts)}<div class="tile-body"><div class="reading"><div class="price-section"><div class="price-box ${dir}"><span class="price">${valuePair(p,num)}</span><span class="currency">${moneyUnit}</span></div><p class="change ${dir}"><span class="change-amount">${dir==='up'?'↑':dir==='down'?'↓':'→'} ${signed(p.change)}</span><span class="change-pct">(${signed(p.changePct)}%)</span></p><p class="price-label">${p.marketOpen?'通常取引中（遅延あり）':'前日終値（直近通常取引）'}${p.value==null?' · 未取得':''}</p><p class="data-date">${japanese?'日本取引日':'米国取引日'} ${esc(p.sessionDate||'—')} ／ 取得 ${stamp(p.lastSuccess)}</p><span class="badge ${old?'warning':''}">${old?'前回保存値・更新確認が必要':'取得成功'}${offline?' · 通信できません':''}</span></div>${highPanels(s,period)}</div><div class="chart-section"><div class="chart-header"><h3>株価の推移</h3><div class="periods" role="group" aria-label="${s.symbol}のチャート期間">${PERIODS.map(([key,label])=>{const hit=alerts.hits.find(h=>h.key===key);return `<button data-symbol="${s.symbol}" data-period="${key}" class="${hit?'period-hit':''}" aria-pressed="${key===period}" ${hit?`title="${esc(hitText(hit))}"`:''}>${label}${hit?`<small>${hit.threshold}％未満</small>`:''}</button>`;}).join('')}</div></div>${graph(s,period)}${old?'<p class="chart-note">取得失敗または古い保存データです。日時を確認してください。</p>':''}<div class="chart-details" aria-label="PER・PBRと目標株価・アナリスト評価"><div><dl class="ratios">${ratios}</dl><p class="source-note">${esc(j.source||'Yahoo!ファイナンス')} · 取得 ${stamp(j.lastSuccess)}</p></div><div class="analysis-container">${analystPanel(s,stamp,offline)}</div></div>${researchPanel(s)}</div></div></article>`;
}
function render(){if(!data)return;const reading=scrollY>0?[...document.querySelectorAll('#stocks>.stock-tile,#us-etfs>.fund-card')].find(el=>{const r=el.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight;}):null;const readingId=reading?.id,readingTop=reading?.getBoundingClientRect().top;document.querySelector('#watchlist-title').textContent='いつもの'+data.stocks.length+'銘柄'+(etfs?'・米国ETF2銘柄':'');container.innerHTML=data.stocks.map(tile).join('');renderStockOverview();const good=data.stocks.filter(s=>!stale(s.price)&&!priceIssue(s)).length;status.textContent=`${offline?'通信できません · ':''}取得処理 ${stamp(data.generatedAt)} · 株価 ${good}/${data.stocks.length} 銘柄${etfs?'・米国ETF 2銘柄（各パネルに取得日時）':''} · 定期取得（実行遅延あり）`;(window.__morningRenderState||(window.__morningRenderState={}))[snapshotName]={...window.__morningRenderState[snapshotName],generatedAt:data.generatedAt};if(readingId){const el=document.getElementById(readingId);if(el)scrollBy({top:el.getBoundingClientRect().top-readingTop,behavior:'instant'});}}
async function load(){
  if(loading)return;loading=true;refresh.disabled=true;
  void prefetchOtherPages(snapshotName);void etfs?.refresh();
  try{data=await updateSnapshot(snapshotName);offline=false;render();}
  catch{offline=true;if(!data){try{data=JSON.parse(localStorage.getItem(japanese?'morning-japan-stocks-v1':'morning-stocks-v1'));}catch{}}if(data)render();else status.textContent='データを取得できませんでした。「更新を確認」で再読み込みしてください。';}
  finally{loading=false;refresh.disabled=false;}
}
container.addEventListener('click',e=>{const reference=e.target.closest('[data-minkabu]');if(reference){e.preventDefault();const note=reference.parentElement.querySelector('.popup-note');try{window.open(reference.href,'_blank',popupFeatures(window.screen));note.textContent='開かない場合は、通常リンクを使用してください。';const fallback=document.createElement('a');fallback.href=reference.href;fallback.target='_blank';fallback.rel='noopener noreferrer';fallback.textContent='通常リンク ↗';note.append(' ',fallback);}catch{note.textContent='小窓を開けませんでした。';const fallback=document.createElement('a');fallback.href=reference.href;fallback.target='_blank';fallback.rel='noopener noreferrer';fallback.textContent='通常リンク ↗';note.append(' ',fallback);}return;}const button=e.target.closest('[data-period],[data-alert-period]');if(!button)return;const period=button.dataset.period||button.dataset.alertPeriod;ranges.set(button.dataset.symbol,period);const stock=data.stocks.find(s=>s.symbol===button.dataset.symbol);button.closest('.stock-tile').outerHTML=tile(stock);renderStockOverview();container.querySelector(`[data-symbol="${stock.symbol}"][data-period="${period}"]`)?.focus({preventScroll:true});});
container.addEventListener('pointermove',e=>{const svg=e.target.closest('svg[data-chart]');if(!svg||!data)return;const stock=data.stocks.find(s=>s.symbol===svg.dataset.chart);const pts=chartPoints(stock.price,ranges.get(stock.symbol)||'6m');const rect=svg.getBoundingClientRect();const pos=(e.clientX-rect.left)/rect.width*720;const index=Math.max(0,Math.min(pts.length-1,Math.round((pos-84)/(704-84)*(pts.length-1))));const point=pts[index];if(!point)return;const time=new Intl.DateTimeFormat('ja-JP',{timeZone:exchangeTimeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(point.time*1000));svg.closest('.chart-section').querySelector('.chart-hover').textContent=`${time} ${japanese?'日本時間':'米国東部時間'} · ${num(point.value)} ${moneyUnit} · 25日線 ${num(point.ma25)} · 75日線 ${num(point.ma75)} · 出来高 ${Number.isFinite(point.volume)?num(point.volume,0)+'株':'未取得'}`;});
refresh.addEventListener('click',load);document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});setInterval(()=>{if(!document.hidden)load();},5*60e3);
if(!japanese&&document.getElementById('us-etfs')){etfs=mountUsEtfs(document.getElementById('us-etfs'),{datetime:stamp,onChange:renderStockOverview});renderStockOverview();}
data=readSnapshot(snapshotName);if(data)render();
void restoreSnapshot(snapshotName).then(saved=>{if(!data&&saved){data=saved;render();}});
load();


watchValuePairs(container);

function updateToday(){updateHeaderDate();}
updateToday();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateToday();});
setInterval(()=>{if(!document.hidden)updateToday();},60000);


window.addEventListener('morning-refresh',load);window.__morningRefreshReady=true;

window.addEventListener('morning-data-health',()=>{if(data)render();else renderStockOverview();});
