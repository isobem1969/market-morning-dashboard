import {highCondition,conditionMarkup} from './high-condition.js?v=selected-period-20261122-v2';
import {drawdownPanel} from './drawdown-panel.js?v=sbi-v-20261130-v1';
import {valuePair,watchValuePairs} from './value-pair.js?v=green-arrow-20261008';
export const FUND_META={
 nikkei_slim:{name:'eMAXIS Slim 国内株式（日経平均）',code:'03311182',sourceLabel:'三菱UFJ銀行の公表値'},
 sox:{name:'ニッセイSOX',code:'29314233'},
 fang:{name:'iFreeNEXT FANG＋',code:'04311181'},
 nasdaq:{name:'SBI NASDAQ100',code:'89311265'},
 nasdaq_ifree:{name:'iFreeNEXT NASDAQ100',code:'04317188'},
 sp500_slim:{name:'eMAXIS Slim 米国株式（S&P500）',code:'03311187',sourceLabel:'三菱UFJ銀行の公表値'},
 allcountry_slim:{name:'eMAXIS Slim 全世界株式（オルカン）',code:'0331418A',sourceLabel:'三菱UFJ銀行の公表値'},
 sbi_v_highdiv:{name:'SBI・V・米国高配当株式インデックス・ファンド（年4回決算型）',code:'89311241',description:'愛称：SBI・V・米国高配当株式（分配重視型）。決算は2・5・8・11月の各20日（休業日は翌営業日）。'},
 schd:{name:'SBI・SCHD（年4回決算型）',code:'8931224C'},
 au_nasdaq_leverage:{name:'auAMレバレッジNASDAQ100為替ヘッジ無し',code:'AY311247',sourceLabel:'auアセットマネジメントの公表値'},
 au_nasdaq_triple:{name:'auAMトリプル・NASDAQ100為替ヘッジ無し',code:'AY31226A',sourceLabel:'auアセットマネジメントの公表値'},
 tqqq:{name:'TQQQ / プロシェアーズ・ウルトラプロQQQ',code:'TQQQ',currency:'USD',sourceLabel:'Yahoo Finance',referenceUrl:'https://us.minkabu.jp/stocks/TQQQ'},
 soxl:{name:'SOXL / Direxion デイリー半導体株ブル3倍ETF',code:'SOXL',currency:'USD',sourceLabel:'Yahoo Finance',referenceUrl:'https://us.minkabu.jp/stocks/SOXL'}
};
export const FUND_PERIODS=[['1d','1日'],['1w','1週'],['1m','1カ月'],['6m','6カ月'],['1y','1年'],['2y','2年']];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(v,d=0)=>Number.isFinite(v)?v.toLocaleString('ja-JP',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
export function fundPoints(history,period='6m'){
 const byDate=new Map();
 for(const p of history||[]){
  if(!Number.isFinite(p.value)||p.value<=0||!/^\d{4}-\d{2}-\d{2}$/.test(p.date))continue;
  const d=new Date(p.date+'T00:00:00Z');
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==p.date)continue;
  byDate.set(p.date,{date:p.date,value:p.value});
 }
 const all=[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
 let s25=0,s75=0;
 const averages=all.map((p,i)=>{s25+=p.value;s75+=p.value;if(i>=25)s25-=all[i-25].value;if(i>=75)s75-=all[i-75].value;return {...p,ma25:i>=24?s25/25:null,ma75:i>=74?s75/75:null};});
 if(!averages.length)return [];
 const end=averages.at(-1).date;
 if(period==='1d')return averages.slice(-1);
 const d=new Date(end+'T00:00:00Z');
 if(period==='1w')d.setUTCDate(d.getUTCDate()-6);
 else{
  const months=({'1m':1,'6m':6,'1y':12,'2y':24})[period]??6,day=d.getUTCDate();
  d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-months);
  d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));
 }
 return averages.filter(p=>p.date>=d.toISOString().slice(0,10));
}
function graph(m,period){
 const etf=FUND_META[m.id].currency==='USD',digits=etf?2:0,unit=etf?'ドル':'円',priceLabel=etf?'株価':'基準価額',fmt=v=>num(v,digits);
 const pts=fundPoints(m.history,period);
 if(!pts.length)return '<div class="fund-empty">この期間の'+priceLabel+'を取得できていません。</div>';
 const values=pts.flatMap(p=>[p.value,p.ma25,p.ma75]).filter(Number.isFinite),low=Math.min(...values),high=Math.max(...values);
 const pad=Math.max((high-low)*.12,high*.003),lo=Math.max(0,low-pad),hi=high+pad,left=84,right=704,top=18,bottom=252;
 const x=i=>pts.length===1?(left+right)/2:left+(right-left)*i/(pts.length-1),y=v=>bottom-(v-lo)/(hi-lo)*(bottom-top);
 const path=key=>{let pen=false;return pts.map((p,i)=>{if(!Number.isFinite(p[key])){pen=false;return '';}const cmd=pen?'L':'M';pen=true;return cmd+x(i).toFixed(2)+','+y(p[key]).toFixed(2);}).join(' ');};
 const line=path('value'),last=pts.at(-1),min=Math.min(...pts.map(p=>p.value)),max=Math.max(...pts.map(p=>p.value));
 const grid=Array.from({length:5},(_,i)=>{const v=lo+(hi-lo)*i/4,yy=y(v);return '<line x1="'+left+'" y1="'+yy+'" x2="'+right+'" y2="'+yy+'" stroke="#e4e9ec"/><text x="'+(left-10)+'" y="'+(yy+4)+'" text-anchor="end">'+fmt(v)+'</text>';}).join('');
 const labels=[...new Set([0,Math.round((pts.length-1)/3),Math.round((pts.length-1)*2/3),pts.length-1])].map(i=>'<text x="'+x(i)+'" y="285" text-anchor="'+(pts.length===1?'middle':i===0?'start':i===pts.length-1?'end':'middle')+'">'+pts[i].date.slice(2).replaceAll('-','/')+'</text>').join('');
 const area=pts.length>1?'<path d="'+line+' L'+right+','+bottom+' L'+left+','+bottom+' Z" fill="url(#fund-fill-'+m.id+')"/>':'';
 return '<div class="fund-legend"><span class="nav-line">'+priceLabel+' <strong>'+fmt(last.value)+'</strong></span><span class="ma25-line">25日線 <strong>'+fmt(last.ma25)+'</strong></span><span class="ma75-line">75日線 <strong>'+fmt(last.ma75)+'</strong></span></div><div class="fund-chart-wrap"><svg class="fund-chart" data-fund-chart="'+m.id+'" viewBox="0 0 720 300" role="img" aria-label="'+esc(FUND_META[m.id].name)+'の'+priceLabel+'と25・75日移動平均"><defs><linearGradient id="fund-fill-'+m.id+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#15536b" stop-opacity=".3"/><stop offset="1" stop-color="#15536b" stop-opacity=".02"/></linearGradient></defs>'+grid+area+'<path d="'+line+'" fill="none" stroke="#15536b" stroke-width="2.4"/><path data-ma="25" d="'+path('ma25')+'" fill="none" stroke="#ee303b" stroke-width="2.6"/><path data-ma="75" d="'+path('ma75')+'" fill="none" stroke="#3168ff" stroke-width="2.6"/><circle cx="'+x(pts.length-1)+'" cy="'+y(last.value)+'" r="4" fill="#15536b"/>'+labels+'</svg></div><div class="fund-chart-footer"><span>'+pts[0].date.replaceAll('-','/')+'〜'+last.date.replaceAll('-','/')+' · '+pts.length+'公表日</span><span>最低 <strong>'+fmt(min)+unit+'</strong> ／ 最高 <strong>'+fmt(max)+unit+'</strong></span></div><p class="fund-hover">グラフに触れると'+priceLabel+'・移動平均を表示</p><p class="fund-chart-note">'+(period==='1d'?'1日は最新公表日の1点です。日中の値動きはありません。':'取得済みの公表値だけを表示。選択期間より履歴が短い場合は、取得できた範囲だけを表示します。')+'25・75日線は25・75営業日の'+priceLabel+'の単純平均。日数不足は表示しません。休場日の値は追加しません。</p>';
}

/* Fund headings: series/provider in green, the index in red at one size for every fund. */
const FUND_TITLES={
 nikkei_slim:{index:'日経平均',sub:['eMAXIS Slim','国内株式']},
 fang:{brand:'iFreeNEXT',index:'FANG＋'},
 nasdaq:{brand:'SBI',index:'NASDAQ100'},
 nasdaq_ifree:{brand:'iFreeNEXT',index:'NASDAQ100'},
 sp500_slim:{index:'S&P500',sub:['eMAXIS Slim','米国株式']},
 allcountry_slim:{index:'オルカン',sub:['eMAXIS Slim','全世界株式']},
 schd:{brand:'SBI',index:'SCHD',notes:['（年4回決算型）']},
 sbi_v_highdiv:{brand:'SBI',index:'VYM',notes:['米国高配当株式インデックス・ファンド','（年4回決算型）']},
 sox:{brand:'ニッセイ',index:'SOX'},
 au_nasdaq_leverage:{top:'auAM レバレッジ',index:'NASDAQ100',notes:['為替ヘッジ無し']},
 au_nasdaq_triple:{top:'auAM トリプル',index:'NASDAQ100',notes:['為替ヘッジ無し']},
 tqqq:{index:'TQQQ',sub:['プロシェアーズ','ウルトラプロQQQ']},
 soxl:{index:'SOXL',sub:['Direxion','デイリー半導体株ブル3倍ETF']}
};
/* Keep the index/ticker prominent while retaining each fund's full name. */
export function fundTitle(id){
 const t=FUND_TITLES[id];
 if(t)return '<span class="fund-title-v2">'+(t.top?'<span class="t-line t-brand">'+esc(t.top)+'</span>':'')+
  '<span class="t-line">'+(t.brand?'<span class="t-brand">'+esc(t.brand)+' </span>':'')+'<span class="t-index">'+esc(t.index)+'</span></span>'+
  (t.sub?'<span class="t-note"><span class="t-brand">'+esc(t.sub[0])+' </span>'+esc(t.sub[1])+'</span>':'')+
  (t.notes?'<span class="t-note">'+t.notes.map(esc).join('<br>')+'</span>':'')+'</span>';
 const stacked={
  au_nasdaq_leverage:['auAMレバレッジNASDAQ100','為替ヘッジ無し'],
  au_nasdaq_triple:['auAMトリプル・NASDAQ100','為替ヘッジ無し'],
  sbi_v_highdiv:['SBI・VYM','米国高配当株式','インデックス・ファンド','（年4回決算型）'],
  schd:['SBI・SCHD','（年4回決算型）'],
  allcountry_slim:['オルカン','eMAXIS Slim 全世界株式'],
  nikkei_slim:['日経平均','eMAXIS Slim 国内株式'],
  sp500_slim:['S&P500','eMAXIS Slim 米国株式'],
  tqqq:['TQQQ','プロシェアーズ・ウルトラプロQQQ'],
  soxl:['SOXL','Direxion デイリー半導体株ブル3倍ETF']
 }[id];
 if(stacked)return '<strong class="fund-title-main">'+esc(stacked[0])+'</strong><small class="title-detail fund-title-description">'+stacked.slice(1).map(esc).join('<br>')+'</small>';

 const names={
  sox:['ニッセイ','SOX',''],
  fang:['iFreeNEXT','FANG＋',''],
  nasdaq:['SBI','NASDAQ100',''],
  nasdaq_ifree:['iFreeNEXT','NASDAQ100',''],
  sp500_slim:['eMAXIS Slim 米国株式','（S&P500）',''],
  allcountry_slim:['eMAXIS Slim 全世界株式','（オルカン）',''],
  schd:['SBI・','SCHD','（年4回決算型）'],
  tqqq:['','TQQQ',' / プロシェアーズ・ウルトラプロQQQ'],
  soxl:['','SOXL',' / Direxion デイリー半導体株ブル3倍ETF']
 };
 const parts=names[id];if(!parts)return esc(FUND_META[id]?.name||id);
 const [prefix,main,suffix]=parts;
 return (prefix?'<small class="title-detail title-prefix">'+esc(prefix)+'</small> ':'')+
  esc(main)+(suffix?' <small class="title-detail">'+esc(suffix.trimStart())+'</small>':'');
}

export function fundAlertState(m,period,q){
 const available=Number.isFinite(Date.parse(m.lastSuccess))&&Date.parse(m.lastSuccess)<=Date.now()+60000&&Number.isFinite(Date.parse(m.asOf))&&Date.parse(m.asOf)<=Date.now()+86400000,reference=!q.usable;
 const check=(high,label)=>highCondition(m.value,high,{available,reference,label});
 const states=FUND_PERIODS.map(([key,label])=>{const points=fundPoints(m.history,key);return {key,label,state:check(points.length?Math.max(...points.map(p=>p.value)):null,label+'最高値')};});
 const all=check(m.peak,'取得履歴最高値'),selected=states.find(s=>s.key===period)?.state;
 return {all,selected,states,active:!!selected?.hit,any:!!(all.hit||states.some(s=>s.state.hit))};
}
export function fundCard(m,q,period,{datetime}){
 period=FUND_PERIODS.some(([key])=>key===period)?period:'6m';
 const meta=FUND_META[m.id],etf=meta.currency==='USD',digits=etf?2:0,unit=etf?'ドル':'円',priceLabel=etf?'株価':'基準価額',fmt=v=>num(v,digits),dir=Number.isFinite(m.change)?m.change>0?'up':m.change<0?'down':'neutral':'neutral';
 const amount=Number.isFinite(m.change)?(m.change>0?'+':m.change<0?'−':'')+fmt(Math.abs(m.change))+unit:'—';
 const pct=Number.isFinite(m.changePct)?' ('+(m.changePct>0?'+':'')+num(m.changePct,2)+'%)':'';
 const points=fundPoints(m.history,period),highest=points.length?points.reduce((a,b)=>b.value>a.value?b:a):null;
 const ratio=highest&&Number.isFinite(m.value)?m.value/highest.value*100:null;
 const drop=ratio===null?null:ratio-100,periodLabel=FUND_PERIODS.find(([key])=>key===period)[1];
 const alerts=fundAlertState(m,period,q);
 const peak='<section class="fund-high'+(alerts.selected?.hit?' high-reached':'')+'" data-fund-high-period="'+period+'"><h3>'+periodLabel+'最高値</h3>'+conditionMarkup(alerts.selected)+'<p class="fund-high-caption">現在'+priceLabel+' / 最高値</p><p class="fund-high-percent">'+num(ratio,1)+'<small>%</small></p><div class="fund-high-meter" aria-hidden="true"><span style="width:'+Math.max(0,Math.min(100,ratio??0))+'%"></span></div><p class="fund-high-price">最高値 <strong>'+fmt(highest?.value)+'</strong> '+unit+'</p><p class="fund-high-drop">最高値から '+(drop===null?'—':(drop<0?'−':drop>0?'+':'')+num(Math.abs(drop),2))+'%</p><p class="fund-high-note">記録日 '+esc(highest?.date||'—')+'<br>取得 '+datetime(m.lastSuccess)+'<br>'+(etf?'米ドル建て・分割調整済み終値':'公表基準価額（1万口あたり）')+'<br>'+(highest?'表示期間 '+esc(points[0].date)+'〜'+esc(points.at(-1).date):'期間内の'+priceLabel+'を取得待ち')+'</p></section>';
 const base=meta.referenceUrl||'https://itf.minkabu.jp/fund/'+meta.code;
 const href=etf?base:base+'#:~:text='+encodeURIComponent('基準価額');
 const rsiTarget=({nasdaq:'ndx',tqqq:'tqqq',soxl:'soxl'})[m.id];
 const referenceAction='<div class="fund-reference-action'+(rsiTarget?' fund-reference-row':'')+'">'+(rsiTarget?'<a class="fund-minkabu fund-rsi-link" href="./nasdaq-rsi.html#price-'+rsiTarget+'" target="_top">NASDAQ100・RSI ↗</a>':'')+'<a class="fund-minkabu" data-fund-minkabu="'+m.id+'" href="'+href+'" target="_blank" rel="noopener noreferrer" aria-label="'+meta.name+'のみんかぶを小窓で開く">みんかぶ</a><span class="fund-popup-note" role="status"></span></div>';
 const source=/^https:\/\//.test(m.sourceUrl)?m.sourceUrl:'#';
 return '<article class="card fund-card '+(alerts.active?'peak-alert-active':'')+'" data-fund="'+m.id+'" aria-label="'+esc(m.name)+'"><div class="fund-heading"><div><h3>'+fundTitle(m.id)+'</h3>'+(meta.description?'<p class="fund-chart-note">'+esc(meta.description)+'</p>':'')+'<span>'+meta.code+(etf?' · 米国ETF / USD':' · 投資信託 / 円')+'</span></div><a href="'+esc(source)+'" target="_blank" rel="noopener noreferrer">'+esc(m.source||meta.sourceLabel||'公表値の配信元')+' ↗</a></div>'+conditionMarkup(alerts.selected)+'<details class="fund-fixed-comparison"><summary>取得履歴全体との比較（期間切替の判定対象外）</summary>'+conditionMarkup(alerts.all)+'</details><div class="fund-body"><div class="fund-reading"><div class="fund-price-box '+dir+'"><span class="fund-price">'+valuePair(m,fmt)+'</span><span>'+unit+'</span></div><p class="fund-change '+dir+'"><span class="change-amount">'+(dir==='up'?'↑':dir==='down'?'↓':'→')+' '+amount+'</span>'+(pct?'<span class="change-pct">'+pct.trim()+'</span>':'')+'</p><p class="fund-date">'+(etf?'米国通常取引の株価 · 1口あたり':'基準価額 · 1万口あたり')+'<br>公表 '+datetime(m.asOf)+' ／ 取得 '+datetime(m.lastSuccess)+'</p><span class="badge">'+(q.usable?'取得成功':esc(q.label))+'</span>'+peak+'</div><div class="fund-plot"><div class="fund-chart-header"><h4>'+priceLabel+'の推移</h4><div class="fund-periods" role="group" aria-label="'+meta.name+'のチャート期間">'+FUND_PERIODS.map(([key,label])=>{const hit=alerts.states.find(s=>s.key===key)?.state.hit;return '<button type="button" class="'+(hit?'period-hit':'')+'" data-fund-id="'+m.id+'" data-fund-period="'+key+'" aria-pressed="'+(key===period)+'">'+label+(hit?'<small>'+hit.threshold+'％未満</small>':'')+'</button>';}).join('')+'</div></div>'+graph(m,period)+drawdownPanel(m)+''+(rsiTarget?'':referenceAction)+'</div></div>'+(rsiTarget?referenceAction:'')+(m.historyNote?'<p class="fund-chart-note">'+esc(m.historyNote)+'</p>':'')+(m.error?'<details class="history-details"><summary>取得エラー</summary>'+esc(m.error)+'</details>':'')+'</article>';
}
export function openFundReference(a){
 const s=window.screen,aw=Number(s.availWidth)||1280,ah=Number(s.availHeight)||800;
 const width=Math.min(520,Math.max(100,aw-48)),height=Math.min(560,Math.max(100,ah-120));
 const left=(Number(s.availLeft)||0)+Math.max(0,aw-width-24),top=(Number(s.availTop)||0)+Math.max(0,ah-height-100);
 const note=a.parentElement.querySelector('.fund-popup-note');
 try{window.open(a.href,'_blank','popup=yes,width='+width+',height='+height+',left='+left+',top='+top+',resizable=yes,scrollbars=yes,noopener');note.textContent='開かない場合は通常リンクを使用してください。';}
 catch{note.textContent='小窓を開けませんでした。';}
 const fallback=document.createElement('a');fallback.href=a.href;fallback.target='_blank';fallback.rel='noopener noreferrer';fallback.textContent='通常リンク ↗';note.append(' ',fallback);
}
export function fundHover(e,metrics,ranges){
 const svg=e.target.closest('[data-fund-chart]');if(!svg)return;
 const m=metrics.find(m=>m.id===svg.dataset.fundChart);if(!m)return;
 const ps=fundPoints(m.history,ranges.get(m.id)||'6m'),r=svg.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*720;
 const index=Math.max(0,Math.min(ps.length-1,Math.round((x-84)/620*Math.max(1,ps.length-1)))),p=ps[index];if(!p)return;
 svg.closest('.fund-plot').querySelector('.fund-hover').textContent=p.date+' · '+(FUND_META[m.id].currency==='USD'?'株価':'基準価額')+' '+num(p.value,FUND_META[m.id].currency==='USD'?2:0)+(FUND_META[m.id].currency==='USD'?'ドル':'円')+' · 25日線 '+num(p.ma25,FUND_META[m.id].currency==='USD'?2:0)+' · 75日線 '+num(p.ma75,FUND_META[m.id].currency==='USD'?2:0);
}


