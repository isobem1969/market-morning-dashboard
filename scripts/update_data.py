"""Public-source collector. No estimates or conversation values are used."""
import concurrent.futures
import csv
import datetime as dt
import io
import json
import math
import pathlib
import re
import urllib.request
from source_support import choose_sources, expected_date, yahoo_fetch

ROOT = pathlib.Path(__file__).resolve().parents[1]
UTC = dt.timezone.utc
SOURCES = {
    'usd': ('ドル円', '円 / 1ドル', 'Yahoo Finance', 'https://finance.yahoo.co.jp/quote/USDJPY=FX'),
    'vix': ('VIX 恐怖指数', '', 'Cboe', 'https://www.cboe.com/tradable_products/vix/'),
    'fear': ('Fear & Greed', '/ 100', 'CNN', 'https://edition.cnn.com/markets/fear-and-greed'),
    'vi': ('日経VI', '', '日本経済新聞社', 'https://indexes.nikkei.co.jp/nkave/index/profile?idx=nk225vi'),
    'brent': ('ブレント原油', 'ドル / バレル', 'Yahoo Finance・Brent先物', 'https://finance.yahoo.com/quote/BZ=F/'),
    'sox': ('ニッセイ SOX', '円 / 1万口', 'ニッセイアセット公式CSV', 'https://www.nam.co.jp/fundinfo/nssifb/data.html'),
    'fang': ('iFreeNEXT FANG+', '円 / 1万口', '大和アセット公式CSV', 'https://www.daiwa-am.co.jp/funds/detail/3346/detail_top.html'),
    'nasdaq': ('SBI NASDAQ100', '円 / 1万口', 'SBI運用会社案内・Wealth Advisor', 'https://apl.wealthadvisor.jp/webasp/sbi_am/pc/basic/sa_2026052101.html'),
    'nasdaq_ifree': ('iFreeNEXT NASDAQ100', '円 / 1万口', '大和アセット公式CSV', 'https://www.daiwa-am.co.jp/funds/detail/3373/detail_top.html'),
    'sp500_slim': ('eMAXIS Slim 米国株式（S&P500）', '円 / 1万口', '三菱UFJ銀行公表CSV', 'https://fs.bk.mufg.jp/webasp/mufg/fund/detail/m00355320.html'),
    'allcountry_slim': ('eMAXIS Slim 全世界株式（オルカン）', '円 / 1万口', '三菱UFJ銀行公表CSV', 'https://fs.bk.mufg.jp/webasp/mufg/fund/detail/m00355920.html'),
    'nikkei_slim': ('eMAXIS Slim 国内株式（日経平均）', '円 / 1万口', '三菱UFJ銀行公表CSV', 'https://fs.bk.mufg.jp/webasp/mufg/fund/detail/m00355820.html'),
    'sbi_v_highdiv': ('SBI・V・米国高配当株式インデックス・ファンド（年4回決算型）', '円 / 1万口', 'SBI運用会社案内・Wealth Advisor', 'https://apl.wealthadvisor.jp/webasp/sbi_am/pc/basic/sa_2024013001.html'),
    'schd': ('SBI・SCHD（年4回決算型）', '円 / 1万口', 'SBI運用会社案内・Wealth Advisor', 'https://apl.wealthadvisor.jp/webasp/sbi_am/pc/basic/sa_2024122003.html'),
    'au_nasdaq_leverage': ('auAMレバレッジNASDAQ100為替ヘッジ無し', '円 / 1万口', 'auアセットマネジメント公式CSV', 'https://www.kddi-am.com/funds/4005/'),
    'au_nasdaq_triple': ('auAMトリプル・NASDAQ100為替ヘッジ無し', '円 / 1万口', 'auアセットマネジメント公式CSV', 'https://www.kddi-am.com/funds/4011/'),
    'tqqq': ('TQQQ / プロシェアーズ・ウルトラプロQQQ', 'USD / 1口', 'Yahoo Finance', 'https://finance.yahoo.com/quote/TQQQ/'),
    'soxl': ('SOXL / Direxion デイリー半導体株ブル3倍ETF', 'USD / 1口', 'Yahoo Finance', 'https://finance.yahoo.com/quote/SOXL/'),
}

def fetch(url, encoding=None):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': '*/*'})
    with urllib.request.urlopen(req, timeout=25) as response:
        data = response.read(8_000_000)
    return data.decode(encoding or 'utf-8-sig')

def iso_date(value):
    digits = re.sub(r'\D', '', value)
    return dt.datetime.strptime(digits[:8], '%Y%m%d').date().isoformat()

def series_result(points, kind, peak=False, history_limit=90):
    clean = {}
    for date, value in points:
        value = float(value)
        if not math.isfinite(value) or value < 0:
            raise ValueError('Invalid numeric value')
        clean[date] = value
    ordered = sorted(clean.items())
    if not ordered:
        raise ValueError('No dated observations')
    date, value = ordered[-1]
    previous = ordered[-2][1] if len(ordered) > 1 else None
    result = {'value': value, 'asOf': date, 'kind': kind,
              'change': value - previous if previous is not None else None,
              'changePct': (value / previous - 1) * 100 if previous else None,
              'history': [{'date': d, 'value': v} for d, v in ordered[-history_limit:]]}
    if peak:
        result['peak'] = max(v for _, v in ordered)
        result['peakLabel'] = '取得した設定来データの最高値'
    return result

def parse_fund_csv(text, fund, history_limit=800):
    rows = csv.DictReader(io.StringIO(text))
    if fund in ('fang', 'nasdaq_ifree'):
        return series_result([(iso_date(r['基準日']), r['基準価額']) for r in rows], '基準価額', True, history_limit=history_limit)
    return series_result([(iso_date(r['日付']), r['基準価額']) for r in rows], '基準価額', True, history_limit=history_limit)


FUND_BACKUPS = {
    'fang': ('04311181', ('iFreeNEXT', 'FANG+'), '2018-01-31'),
    'nasdaq_ifree': ('04317188', ('iFreeNEXT', 'NASDAQ100'), '2018-08-31'),
    'sox': ('29314233', ('ニッセイ', 'SOX'), '2023-03-31'),
    'nasdaq': ('89311265', ('SBI', 'NASDAQ100'), '2026-05-21'),
    'sbi_v_highdiv': ('89311241', ('SBI・V・米国高配当株式インデックス・ファンド（年4回決算型）',), '2024-01-30'),
    'schd': ('8931224C', ('SBI', 'S・米国高配当株式ファンド', '年4回決算型'), '2024-12-20'),
    'sp500_slim': ('03311187', ('eMAXIS', 'S&P500'), '2018-07-03'),
    'allcountry_slim': ('0331418A', ('eMAXIS', 'オール・カントリー'), '2018-10-31'),
    'nikkei_slim': ('03311182', ('eMAXIS', '日経平均'), '2018-02-02'),
    'au_nasdaq_leverage': ('AY311247', ('auAMレバレッジNASDAQ100為替ヘッジ無し',), '2024-07-26'),
    'au_nasdaq_triple': ('AY31226A', ('auAMトリプル・NASDAQ100為替ヘッジ無し',), '2026-10-15'),
}


AU_FUNDS = {'au_nasdaq_leverage': '4005', 'au_nasdaq_triple': '4011'}


def parse_au_history(text, key, history_limit=800):
    rows = csv.DictReader(io.StringIO(text.lstrip('\ufeff')))
    if rows.fieldnames != ['基準日', '基準価額', '分配金', '分配金再投資基準価額', '純資産総額']:
        raise ValueError('auAM CSV NAV header mismatch')
    points, seen = [], set()
    start = FUND_BACKUPS[key][2]
    for row in rows:
        raw = row['基準日'].strip()
        if not re.fullmatch(r'\d{8}', raw):
            raise ValueError('Invalid auAM NAV date')
        date = iso_date(raw)
        value = float(row['基準価額'].replace(',', ''))
        if date < start or date in seen or not math.isfinite(value) or value <= 0:
            raise ValueError('Duplicate, pre-inception or invalid auAM NAV')
        seen.add(date); points.append((date, value))
    result = series_result(points, '基準価額', True, history_limit)
    result['historyStart'] = min(seen)
    return result


def parse_sbi_history(text, key, history_limit=800):
    import unicodedata
    normalize = lambda s: re.sub(r'\s+', '', unicodedata.normalize('NFKC', s)).upper()
    rows = list(csv.reader(io.StringIO(text)))
    name = next((r[1] for r in rows if len(r)>1 and r[0]=='ファンド名'), '')
    if not all(normalize(word) in normalize(name) for word in FUND_BACKUPS[key][1]):
        raise ValueError('SBI CSV fund identity mismatch')
    if key in ('fang', 'nasdaq_ifree') and ('毎月' in name or '予想分配' in name):
        raise ValueError('Different distribution class')
    heading = next((i for i,r in enumerate(rows) if r[:2]==['年月日', '基準価額（円）']), None)
    if heading is None:
        raise ValueError('SBI CSV NAV header missing')
    points = []
    seen = set()
    for row in rows[heading+1:]:
        if not row or not any(row):
            continue
        date = dt.datetime.strptime(row[0], '%Y/%m/%d').date().isoformat()
        value = float(row[1].replace(',', ''))
        if date in seen or not math.isfinite(value) or value<=0:
            raise ValueError('Duplicate date or invalid SBI NAV')
        seen.add(date); points.append((date, value))
    result = series_result(points, '基準価額', True, history_limit=history_limit)
    result['historyStart'] = min(seen)
    return result


def sbi_history(key, history_limit=800):
    from urllib.parse import urlencode
    code, _, start = FUND_BACKUPS[key]
    end = dt.datetime.now(UTC).astimezone(__import__('zoneinfo').ZoneInfo('Asia/Tokyo')).date().isoformat()
    query = {'fund_sec_code':code}
    for prefix, date in [('from', start), ('to', end)]:
        for part, value in zip(('yyyy','mm','dd'), date.split('-')):
            query[f'in_term_{prefix}_{part}'] = value
    url = 'https://site0.sbisec.co.jp/marble/fund/history/standardprice/standardPriceHistoryCsvAction.do?'+urlencode(query)
    return parse_sbi_history(fetch(url, 'cp932'), key, history_limit)


def fund_history(key, history_limit=800):
    """The same complete price series feeds the chart and the drawdown comparison."""
    def official():
        if key in AU_FUNDS:
            return parse_au_history(fetch(f'https://www.kddi-am.com/wp-content/themes/aufunds/csv/fund_nav_{AU_FUNDS[key]}.csv', 'cp932'),key,history_limit)
        if key in ('fang', 'nasdaq_ifree'):
            code = '3346' if key=='fang' else '3373'
            return parse_fund_csv(fetch(f'https://www.daiwa-am.co.jp/funds/detail/csv_out.php?code={code}&type=1','cp932'),key,history_limit)
        if key=='sox':
            return parse_fund_csv(fetch('https://www.nam.co.jp/fundinfo/data/csv.php?fund_code=122309','cp932'),key,history_limit)
        if key in ('sp500_slim','allcountry_slim','nikkei_slim'):
            code = {'sp500_slim':'m00355320','allcountry_slim':'m00355920','nikkei_slim':'m00355820'}[key]
            return parse_mufg_csv(fetch(f'https://fs.bk.mufg.jp/webasp/mufg/fund/detail/chart/csv/{code}.csv','cp932'),history_limit)
        code = {'nasdaq':'2026052101','schd':'2024122003','sbi_v_highdiv':'2024013001'}[key]
        nav = parse_wealthadvisor_xml(fetch(f'https://apl.wealthadvisor.jp/xml/chart/funddata/{code}.xml','cp932'),history_limit)
        latest = nasdaq_page(key)
        points = {p['date']:p['value'] for p in nav['history']}
        if latest['asOf'] >= nav['asOf']:
            points[latest['asOf']] = latest['value']
        return series_result(list(points.items()),'基準価額',True,history_limit)
    code = FUND_BACKUPS[key][0]
    result = choose_sources([
        (SOURCES[key][2], SOURCES[key][3], official),
        ('SBI証券・公表基準価額CSV',f'https://site0.sbisec.co.jp/marble/fund/history/standardprice.do?fund_sec_code={code}',lambda:sbi_history(key,history_limit))
    ], minimum_date=expected_date())
    if key in AU_FUNDS:
        start = result.get('historyStart') or result['history'][0]['date']
        result['historyNote'] = f"設定日 {FUND_BACKUPS[key][2]} ／ 取得済み期間 {start}〜{result['asOf']}。基準価額（1万口あたり）で計算。分配金再投資・受取分配金込みの損益ではありません。"
    return result


def parse_mufg_csv(text, history_limit=800):
    # The official inception-history CSV starts each observation with date, NAV.
    # Skip headings and notices; do not use reinvested NAV or net assets columns.
    points = []
    for row in csv.reader(io.StringIO(text)):
        if not row or not re.fullmatch(r'(?:\d{8}|\d{4}[/-]\d{1,2}[/-]\d{1,2})', row[0].strip()):
            continue
        if len(row) < 2:
            raise ValueError('MUFG CSV observation has no NAV')
        date = row[0].strip()
        if re.fullmatch(r'\d{8}', date):
            date = dt.datetime.strptime(date, '%Y%m%d').date().isoformat()
        else:
            date = dt.datetime.strptime(date.replace('-', '/'), '%Y/%m/%d').date().isoformat()
        nav = float(row[1].strip().replace(',', ''))
        if not math.isfinite(nav) or nav <= 0:
            raise ValueError('MUFG CSV NAV must be positive')
        points.append((date, nav))
    return series_result(points, '基準価額', True, history_limit=history_limit)

def yahoo(symbol):
    from urllib.parse import quote
    obj = json.loads(yahoo_fetch(fetch,'https://query1.finance.yahoo.com/v8/finance/chart/' + quote(symbol, safe='') + '?range=2y&interval=1d'))['chart']['result'][0]
    meta = obj['meta']
    from zoneinfo import ZoneInfo
    tz = ZoneInfo(meta['exchangeTimezoneName'])
    closes = obj['indicators']['quote'][0]['close']
    points = [(dt.datetime.fromtimestamp(t, tz).date().isoformat(), v) for t, v in zip(obj['timestamp'], closes) if v is not None]
    t = meta['regularMarketTime']
    date = dt.datetime.fromtimestamp(t, tz).date().isoformat()
    points.append((date, meta['regularMarketPrice']))
    result = series_result(points, '市場値（遅延の可能性）', history_limit=800)
    result['asOf'] = dt.datetime.fromtimestamp(t, UTC).isoformat()
    result['timeZone'] = meta['exchangeTimezoneName']
    # A daily series can include today's partial bar. Compare with the last prior day.
    prev = next((v for d, v in reversed(sorted(dict(points).items())) if d < date), None)
    result['change'] = result['value'] - prev if prev is not None else None
    result['changePct'] = (result['value'] / prev - 1) * 100 if prev else None
    return result

def cboe():
    rows = csv.DictReader(io.StringIO(fetch('https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv')))
    points = [(dt.datetime.strptime(r['DATE'], '%m/%d/%Y').date().isoformat(), r['CLOSE']) for r in rows]
    return series_result(points, '米国市場・日次終値', history_limit=400)

def nikkei():
    text = fetch('https://indexes.nikkei.co.jp/nkave/historical/nikkei_stock_average_vi_daily_jp.csv', 'cp932')
    rows = list(csv.reader(io.StringIO(text)))[1:]
    return series_result([(iso_date(r[0]), r[1]) for r in rows if len(r) >= 2 and re.match(r'^\d{4}/', r[0])], '日本市場・日次終値')

def cnn_direct():
    data = json.loads(fetch('https://production.dataviz.cnn.io/index/fearandgreed/graphdata'))
    current = data['fear_and_greed']
    score = float(current['score'])
    if not 0 <= score <= 100:
        raise ValueError('CNN score out of range')
    points = [(dt.datetime.fromtimestamp(p['x'] / 1000, UTC).date().isoformat(), p['y']) for p in data.get('fear_and_greed_historical', {}).get('data', [])]
    as_of = current['timestamp']
    points.append((as_of[:10], score))
    result = series_result(points, 'CNN公表値')
    result['asOf'] = as_of
    # Historical series may include intraday observations; use CNN's previous_close.
    previous = current.get('previous_close')
    result['change'] = score - float(previous) if previous is not None else None
    result['changePct'] = None
    result['source'] = 'CNN'
    result['sourceUrl'] = SOURCES['fear'][3]
    return result

def parse_fear_feed(data):
    dates, values = data.get('dates'), data.get('values')
    if not isinstance(dates, list) or not dates or not isinstance(values, list) or len(dates) != len(values):
        raise ValueError('Fear & Greed feed has invalid series')
    points = []
    for date, value in zip(dates, values):
        if not isinstance(date, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date):
            raise ValueError('Fear & Greed feed has invalid date')
        dt.date.fromisoformat(date)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not 0 <= value <= 100:
            raise ValueError('Fear & Greed feed score out of range')
        points.append((date, value))
    result = series_result(points, '外部配信値（CNN直接取得不可）')
    result['changePct'] = None
    result['source'] = 'Fear & Greed Graph（外部配信）'
    result['sourceUrl'] = 'https://fearandgreedgraph.com/data'
    return result

def cnn():
    try:
        return cnn_direct()
    except Exception as direct_error:
        try:
            return parse_fear_feed(json.loads(fetch('https://fearandgreedgraph.com/api/fear-greed')))
        except Exception as feed_error:
            raise ValueError(f'CNN: {direct_error}; external feed: {feed_error}') from feed_error

def nasdaq():
    latest = nasdaq_page()
    try:
        archive = nasdaq_xml()
        if archive['asOf'] > latest['asOf']:
            return archive
        points = [(p['date'], p['value']) for p in archive['history']]
        points.append((latest['asOf'], latest['value']))
        combined = series_result(points, '基準価額', history_limit=800)
        latest['history'] = combined['history']
        latest['peak'] = max(archive['peak'], latest['value'])
        latest['peakLabel'] = '取得した設定来データの最高値'
    except Exception:
        # The published price still works when the chart archive is unavailable.
        latest['historyNote'] = 'チャートの取得失敗・保存済み観測値のみ'
    return latest


def parse_wealthadvisor_xml(text, history_limit=800):
    import xml.etree.ElementTree as ET
    root = ET.fromstring(text)
    points = []
    for year in root.findall('.//year'):
        for month in year.findall('month'):
            for day in month.findall('day'):
                if day.get('price') and day.get('indication') == '1':
                    date = year.get('value') + month.get('value') + day.get('value')
                    nav = float(day.get('price'))
                    if not math.isfinite(nav) or nav <= 0:
                        raise ValueError('Invalid published NAV')
                    points.append((iso_date(date), nav))
    return series_result(points, '基準価額', True, history_limit=history_limit)

def nasdaq_xml():
    import xml.etree.ElementTree as ET
    # The chart XML is linked by the SBI-provided fund detail page.
    xml = fetch('https://apl.wealthadvisor.jp/xml/chart/funddata/2026052101.xml', 'cp932')
    root = ET.fromstring(xml)
    points = []
    for year in root.findall('.//year'):
        for month in year.findall('month'):
            for day in month.findall('day'):
                if day.get('price') and day.get('indication') == '1':
                    date = year.get('value') + month.get('value') + day.get('value')
                    points.append((iso_date(date), day.get('price')))
    if points:
        return series_result(points, '基準価額', True, history_limit=800)
    raise ValueError('NASDAQ chart has no observations')

def nasdaq_page(key='nasdaq'):
    text = fetch(SOURCES[key][3])
    value = re.search(r'<span class="fprice">([\d,]+)</span>', text)
    date = re.search(r'<span class="ptdate">(\d{4}年\d{2}月\d{2}日)</span>', text)
    change = re.search(r'<div class="fprice(?: (plus|minus))?"[^>]*>(.*?)</div>', text, re.S)
    if not value or not date or not change:
        raise ValueError('NASDAQ page structure changed')
    body = re.sub(r'<[^>]+>', '', change[2])
    amount = re.search(r'([\d,]+)円', body)
    percent = re.search(r'([\d.]+)%', body)
    if not amount:
        raise ValueError('NASDAQ change missing')
    result = series_result([(iso_date(date[1]), value[1].replace(',', ''))], '基準価額')
    sign = -1 if change[1] == 'minus' else 1
    result['change'] = sign * float(amount[1].replace(',', ''))
    result['changePct'] = sign * float(percent[1]) if percent else None
    return result


def schd():
    latest = nasdaq_page('schd')
    try:
        archive = parse_wealthadvisor_xml(fetch('https://apl.wealthadvisor.jp/xml/chart/funddata/2024122003.xml', 'cp932'))
        if archive['asOf'] > latest['asOf']:
            return archive
        points = [(p['date'], p['value']) for p in archive['history']]
        points.append((latest['asOf'], latest['value']))
        latest['history'] = series_result(points, '基準価額', history_limit=800)['history']
        latest['peak'] = max(archive['peak'], latest['value'])
        latest['peakLabel'] = '取得した設定来データの最高値'
    except Exception:
        latest['historyNote'] = 'チャートの取得失敗・保存済み観測値のみ'
    return latest

def leveraged_etf_history(symbol):
    if symbol not in ('TQQQ', 'SOXL'):
        raise ValueError('Unsupported leveraged ETF')
    from zoneinfo import ZoneInfo
    end = int(dt.datetime.now(UTC).timestamp()) + 86400
    data = json.loads(yahoo_fetch(fetch,f'https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?period1=0&period2={end}&interval=1d'))
    obj = data['chart']['result'][0]
    if obj['meta'].get('symbol') != symbol or obj['meta'].get('currency') != 'USD':
        raise ValueError('Unexpected '+symbol+' symbol or currency')
    tz = ZoneInfo(obj['meta']['exchangeTimezoneName'])
    closes = obj['indicators']['quote'][0]['close']
    points = [(dt.datetime.fromtimestamp(t, tz).date().isoformat(), float(v))
              for t, v in zip(obj['timestamp'], closes) if v is not None]
    result = series_result(points, '米国通常取引・日次株価（分割調整済み）', True, history_limit=100000)
    # A truncated response must never silently become an inception comparison.
    if result['history'][0]['date'] > {'TQQQ':'2010-02-12','SOXL':'2010-03-12'}[symbol]:
        raise ValueError(symbol+' inception history is incomplete')
    result['peakLabel'] = '取得した上場来最高終値（分割調整済み）'
    if obj['meta'].get('regularMarketTime'):
        result['asOf'] = dt.datetime.fromtimestamp(obj['meta']['regularMarketTime'], UTC).isoformat()
    result['timeZone'] = obj['meta']['exchangeTimezoneName']
    result['historyNote'] = ('TQQQはNASDAQ100' if symbol=='TQQQ' else 'SOXLは半導体株指数')+'の日次騰落率の3倍を目標とする米国ETFです。長期間の騰落率が3倍になるわけではありません。価格・下落率は米ドル建てで、分配金再投資・為替変動は含みません。'
    return result


def tqqq_history():
    return leveraged_etf_history('TQQQ')

def soxl_history():
    return leveraged_etf_history('SOXL')

ADAPTERS = {
    'usd': lambda: yahoo('USDJPY=X'), 'vix': cboe, 'fear': cnn, 'vi': nikkei,
    'brent': lambda: yahoo('BZ=F'),
    'sox': lambda: parse_fund_csv(fetch('https://www.nam.co.jp/fundinfo/data/csv.php?fund_code=122309', 'cp932'), 'sox'),
    'fang': lambda: parse_fund_csv(fetch('https://www.daiwa-am.co.jp/funds/detail/csv_out.php?code=3346&type=1', 'cp932'), 'fang'),
    'nasdaq': nasdaq,
    'nasdaq_ifree': lambda: parse_fund_csv(fetch('https://www.daiwa-am.co.jp/funds/detail/csv_out.php?code=3373&type=1', 'cp932'), 'nasdaq_ifree'),
    'sp500_slim': lambda: parse_mufg_csv(fetch('https://fs.bk.mufg.jp/webasp/mufg/fund/detail/chart/csv/m00355320.csv', 'cp932')),
    'allcountry_slim': lambda: parse_mufg_csv(fetch('https://fs.bk.mufg.jp/webasp/mufg/fund/detail/chart/csv/m00355920.csv', 'cp932')),
    'nikkei_slim': lambda: parse_mufg_csv(fetch('https://fs.bk.mufg.jp/webasp/mufg/fund/detail/chart/csv/m00355820.csv', 'cp932')),
    'schd': schd,
    'tqqq': tqqq_history,
    'soxl': soxl_history,
}
ADAPTERS.update({key:(lambda key=key:fund_history(key)) for key in FUND_BACKUPS})
ADAPTERS['vix'] = lambda: choose_sources([
    ('Cboe', SOURCES['vix'][3], cboe),
    ('Yahoo Finance・VIX', 'https://finance.yahoo.com/quote/%5EVIX/', lambda:yahoo('^VIX'))
], minimum_date=expected_date('XNYS','daily'))

def merge_observation(key, observation, previous, now):
    as_of = dt.datetime.fromisoformat(observation['asOf'].replace('Z', '+00:00'))
    as_of = as_of.replace(tzinfo=UTC) if as_of.tzinfo is None else as_of
    if as_of > now + dt.timedelta(hours=24):
        raise ValueError('Source timestamp is in the future')
    if previous.get('asOf') and observation['asOf'][:10] < previous['asOf'][:10]:
        raise ValueError('Source returned an older observation')
    points = {p['date']: p['value'] for p in previous.get('history', [])}
    points.update({p['date']: p['value'] for p in observation['history']})
    history_limit = 800 if key in ('sox', 'fang', 'nasdaq', 'nasdaq_ifree', 'sp500_slim', 'allcountry_slim', 'nikkei_slim', 'schd', 'sbi_v_highdiv', *AU_FUNDS, 'tqqq', 'soxl', 'usd', 'brent') else 400 if key == 'vix' else 90
    observation['history'] = [{'date': d, 'value': v} for d, v in sorted(points.items())[-history_limit:]]
    return {**observation, 'status': 'ok', 'lastSuccess': now.isoformat(), 'attemptedAt': now.isoformat(), 'error': None}

def collect_one(key, previous, now):
    name, unit, source, url = SOURCES[key]
    base = {'id': key, 'name': name, 'unit': unit, 'source': source, 'sourceUrl': url}
    try:
        result = merge_observation(key, ADAPTERS[key](), previous, now)
    except Exception as exc:
        # Keep the previous observation AND its original dates. Never mark it current.
        result = {**previous, 'status': 'error', 'attemptedAt': now.isoformat(),
                  'error': f'{type(exc).__name__}: {exc}'[:200]}
        if hasattr(exc, 'attempts'):
            result['sourceAttempts'] = exc.attempts
    return {**result, **base, 'source': result.get('source', source), 'sourceUrl': result.get('sourceUrl', url)}

def main():
    path = ROOT / 'public/data/market.json'
    old = json.loads(path.read_text()) if path.exists() else {}
    previous = {m['id']: m for m in old.get('metrics', [])}
    now = dt.datetime.now(UTC)
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(collect_one, key, previous.get(key, {}), now) for key in SOURCES]
        metrics = [f.result() for f in futures]
    output = {'schemaVersion': 1, 'generatedAt': now.isoformat(), 'metrics': metrics}
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(output, ensure_ascii=False, indent=2) + '\n')
    tmp.replace(path)
    for m in metrics:
        print(m['id'], m['status'], m.get('asOf', '未取得'), m.get('error') or '')

if __name__ == '__main__':
    main()


