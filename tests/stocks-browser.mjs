import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chartPoints} from '../public/stocks-logic.js';
const saved=JSON.parse(await fs.readFile('public/data/stocks.json','utf8'));
async function assertAveragePaths(tile,period){
 const points=chartPoints(saved.stocks.find(s=>s.symbol==='AAPL').price,period);
 for(const days of [25,75]){
  const count=points.filter(p=>Number.isFinite(p[`ma${days}`])).length;
  const path=await tile.locator(`[data-ma="${days}"]`).getAttribute('d');
  assert.equal((path.match(/M/g)||[]).length+(path.match(/L/g)||[]).length,count,`${period} MA${days}: one coordinate per available observation`);
 }
}
const server=spawn('python',['-m','http.server','8766','--directory','public'],{stdio:'ignore'});
let browser;
try{
 for(let i=0;i<40;i++){try{if((await fetch('http://127.0.0.1:8766')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await fs.mkdir('screenshots',{recursive:true});
 for(const [name,width,height] of [['mac',1440,1000],['iphone',390,844],['ipad-mini',744,1133],['small-iphone',320,700]]){
  await page.setViewportSize({width,height});await page.goto('http://127.0.0.1:8766/stocks.html');await page.waitForSelector('.stock-tile');
  assert.equal(await page.locator('.stock-tile').count(),14);
  assert.equal(await page.locator('.research-panel').count(),14);
  // BRK.A追加（11/24）で、評価未登録の6項目が増えた
  assert.equal(await page.locator('.research-missing').count(),39);
  const missing=page.locator('.stock-tile[data-symbol="AAPL"] .research-missing');
  for(const link of await missing.all()){
   assert.equal(await link.getAttribute('href'),'https://us.minkabu.jp/stocks/AAPL/researches');
   assert.equal(await link.getAttribute('target'),'_blank');
  }
  await assertAveragePaths(page.locator('.stock-tile[data-symbol="AAPL"]'),'6m');
  const nvda=page.locator('.stock-tile[data-symbol="NVDA"] .research-panel');
  assert.equal(await nvda.locator('.research-badge.green').innerText(),'割高');
  assert.equal(await nvda.locator('.research-badge.orange').innerText(),'割安');
  assert.equal(await nvda.locator('.research-target').innerText(),'$266.36');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${name} stocks overflow`);
  await page.screenshot({path:`screenshots/stocks-${name}.png`,fullPage:true});
 }
 const aapl=page.locator('[data-symbol="AAPL"].stock-tile');
 for(const label of ['1日','1週','1カ月','6カ月','1年','2年']){
  await aapl.getByRole('button',{name:label,exact:true}).click();
  assert.equal(await aapl.getByRole('button',{name:label,exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await aapl.locator('.periods [aria-pressed="true"]').count(),1);
  await assertAveragePaths(aapl,({'1日':'1d','1週':'1w','1カ月':'1m','6カ月':'6m','1年':'1y','2年':'2y'})[label]);
 }
 assert.equal(await page.locator('[data-symbol="MSFT"].stock-tile').getByRole('button',{name:'6カ月',exact:true}).getAttribute('aria-pressed'),'true');
 const now=new Date().toISOString();
 const fixture={...saved,generatedAt:now,stocks:saved.stocks.map(s=>({...s,price:{...s.price,status:'ok',lastSuccess:now},japan:{status:'ok',lastSuccess:now,ratios:{per:{value:null},pbr:{value:5}},sentiment:{buy:60,hold:15,sell:25}}}))};
 await page.route('**/data/stocks.json?*',route=>route.fulfill({json:fixture}));
 await page.getByRole('button',{name:'更新を確認'}).click();
 await page.waitForFunction(()=>document.querySelector('.buy-label')?.textContent.includes('60.0'));
 assert.equal(await aapl.locator('.gauge .buy').evaluate(el=>el.style.width),'60%');
 assert.equal(await aapl.locator('.gauge .sell').evaluate(el=>el.style.width),'25%');
 assert.equal(await aapl.locator('.gauge .sell').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(58, 153, 70)');
 assert.equal(await aapl.getByText('公表値なし',{exact:true}).count(),1);
 fixture.stocks=fixture.stocks.map(s=>({...s,price:{...s.price,status:'error'},japan:{...s.japan,status:'error',sentiment:null}}));
 await page.getByRole('button',{name:'更新を確認'}).click();
 await page.waitForFunction(()=>document.querySelector('.badge')?.textContent.includes('前回保存値'));
 assert.equal(await aapl.locator('.gauge .buy').count(),0);
 await page.unrouteAll();await context.setOffline(true);await page.getByRole('button',{name:'更新を確認'}).click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('通信できません'));
 assert.deepEqual(errors,[]);
 console.log('PASS: 14 stocks, 4 viewport sizes, 6 independent chart ranges, sentiment with neutral, missing PER, stale and offline data');
}finally{await browser?.close();server.kill();}
