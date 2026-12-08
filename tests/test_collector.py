import datetime as dt
import importlib.util
import pathlib
import sys
import unittest
from unittest.mock import patch
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
spec=importlib.util.spec_from_file_location('collector',pathlib.Path(__file__).resolve().parents[1]/'scripts/update_data.py')
c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)

class CollectorTest(unittest.TestCase):
    def test_yahoo_requests_two_years_and_retains_daily_history(self):
        first=dt.datetime(2024,10,7,tzinfo=c.UTC)
        times=[int((first+dt.timedelta(days=i)).timestamp()) for i in range(730)]
        obj={'chart':{'result':[{'meta':{'exchangeTimezoneName':'UTC','regularMarketTime':times[-1],'regularMarketPrice':160},'timestamp':times,'indicators':{'quote':[{'close':[100+i*.01 for i in range(730)]}]}}]}}
        for key,symbol in [('usd','USDJPY=X'),('brent','BZ=F')]:
            obj['chart']['result'][0]['meta']['symbol']=symbol
            with patch.object(c,'fetch',return_value=c.json.dumps(obj)) as fetch:
                result=c.yahoo(symbol)
            self.assertIn('?range=2y&interval=1d',fetch.call_args[0][0])
            self.assertEqual(len(result['history']),730)
            self.assertEqual(result['value'],160)
            self.assertAlmostEqual(result['change'],160-(100+728*.01))
            merged=c.merge_observation(key,result,{},dt.datetime(2026,10,7,tzinfo=c.UTC))
            self.assertEqual(len(merged['history']),730)

    def test_fund_history_retains_two_years_plus_average_context(self):
        points=[((dt.date(2023,1,1)+dt.timedelta(days=i)).isoformat(),10000+i) for i in range(900)]
        text='基準日,基準価額\n'+''.join(d.replace('-','')+','+str(v)+'\n' for d,v in points)
        result=c.parse_fund_csv(text,'fang')
        self.assertEqual(len(result['history']),800)
        for key in ('sox','fang','nasdaq'):
            merged=c.merge_observation(key,result,{},dt.datetime(2026,10,7,tzinfo=c.UTC))
            self.assertEqual(len(merged['history']),800)


    def test_mufg_csv_uses_nav_not_reinvested_nav_or_assets(self):
        text='ファンド名,eMAXIS Slim\n日付,基準価額,分配金再投資基準価額,純資産総額\n2026/10/19,"20,000",25000,999999\n2026/10/16,21000,26000,999999\n'
        result=c.parse_mufg_csv(text)
        self.assertEqual(result['value'],20000)
        self.assertEqual(result['asOf'],'2026-10-19')
        self.assertEqual(result['change'],-1000)
        self.assertAlmostEqual(result['changePct'],-1000/21000*100)
        self.assertEqual(result['peak'],21000)

    def test_mufg_funds_keep_full_chart_context_and_fail_safely(self):
        points=[((dt.date(2023,1,1)+dt.timedelta(days=i)).isoformat(),10000+i) for i in range(900)]
        text='日付,基準価額\n'+''.join(d+','+str(v)+'\n' for d,v in points)
        result=c.parse_mufg_csv(text)
        for key in ('sp500_slim','allcountry_slim','nikkei_slim'):
            merged=c.merge_observation(key,result,{},dt.datetime(2026,10,20,tzinfo=c.UTC))
            self.assertEqual(len(merged['history']),800)
            with patch.dict(c.ADAPTERS,{key:lambda: (_ for _ in ()).throw(ValueError('blocked'))}):
                failed=c.collect_one(key,merged,dt.datetime(2026,10,20,tzinfo=c.UTC))
            self.assertEqual(failed['status'],'error')
            self.assertEqual(failed['lastSuccess'],merged['lastSuccess'])
            self.assertEqual(failed['value'],merged['value'])
        for bad in ('<html>Access denied</html>','日付,基準価額\n2026/10/19,0\n','日付,基準価額\n2026/10/19,nan\n'):
            with self.assertRaises(ValueError):
                c.parse_mufg_csv(bad)

    def test_vix_retains_a_year_of_history_when_merged(self):
        points=[((dt.date(2025,1,1)+dt.timedelta(days=i)).isoformat(),15+i%5) for i in range(500)]
        result=c.series_result(points,'VIX',history_limit=400)
        self.assertEqual(len(result['history']),400)
        merged=c.merge_observation('vix',result,{},dt.datetime(2026,10,5,tzinfo=c.UTC))
        self.assertEqual(len(merged['history']),400)
        self.assertEqual(len(c.merge_observation('vi',result,{},dt.datetime(2026,10,5,tzinfo=c.UTC))['history']),90)

    def test_failure_preserves_original_observation_date(self):
        previous={'value':31,'asOf':'2026-09-30','lastSuccess':'2026-09-30T10:00:00Z','history':[]}
        with patch.dict(c.ADAPTERS,{'fear':lambda: (_ for _ in ()).throw(ValueError('blocked'))}):
            result=c.collect_one('fear',previous,dt.datetime(2026,10,1,tzinfo=c.UTC))
        self.assertEqual(result['asOf'],previous['asOf'])
        self.assertEqual(result['lastSuccess'],previous['lastSuccess'])
        self.assertEqual(result['status'],'error')

    def test_csv_sorts_and_uses_real_peak(self):
        result=c.parse_fund_csv('基準日,基準価額\n20261001,11000\n20260929,12000\n20260930,10000\n','fang')
        self.assertEqual(result['value'],11000)
        self.assertEqual(result['change'],1000)
        self.assertEqual(result['peak'],12000)

    def test_nasdaq_zero_change_is_valid(self):
        html='<span class="fprice">10,000</span><span class="ptdate">2026年10月01日</span><div class="fprice">0円（0.00%）</div>'
        with patch.object(c,'fetch',return_value=html):
            result=c.nasdaq_page()
        self.assertEqual(result['value'],10000)
        self.assertEqual(result['change'],0)

    def test_future_and_regressed_observations_rejected(self):
        now=dt.datetime(2026,10,1,tzinfo=c.UTC)
        for new,old in [('2026-10-10',{}),('2026-09-20',{'asOf':'2026-09-30'})]:
            with self.assertRaises(ValueError):
                c.merge_observation('vix',{'asOf':new,'history':[]},old,now)

class FearFeedTest(unittest.TestCase):
    def test_direct_failure_uses_dated_external_feed(self):
        feed={'dates':['2026-09-30','2026-10-01'],'values':[29,28]}
        with patch.object(c, 'cnn_direct', side_effect=ValueError('418')), patch.object(c, 'fetch', return_value=c.json.dumps(feed)):
            result=c.collect_one('fear',{},dt.datetime(2026,10,2,tzinfo=c.UTC))
        self.assertEqual(result['status'],'ok')
        self.assertEqual(result['value'],28)
        self.assertEqual(result['asOf'],'2026-10-01')
        self.assertEqual(result['change'],-1)
        self.assertIn('外部配信',result['source'])
        self.assertEqual(result['sourceUrl'],'https://fearandgreedgraph.com/data')

    def test_direct_source_is_preferred(self):
        with patch.object(c,'cnn_direct',return_value={'value':31}), patch.object(c,'fetch') as fetch:
            self.assertEqual(c.cnn()['value'],31)
            fetch.assert_not_called()

    def test_invalid_external_feed_is_rejected(self):
        for feed in [
            {'dates':[],'values':[]},
            {'dates':['2026-10-01'],'values':[28,29]},
            {'dates':['2026-10-01'],'values':[101]},
            {'dates':['2026-10-01'],'values':[float('nan')]},
            {'dates':['2026-10-01'],'values':[True]},
            {'dates':['2026-02-30'],'values':[28]},
        ]:
            with self.subTest(feed=feed), self.assertRaises(ValueError):
                c.parse_fear_feed(feed)

    def test_both_sources_fail_without_inventing_values(self):
        with patch.object(c,'cnn_direct',side_effect=ValueError('blocked')), patch.object(c,'fetch',side_effect=ValueError('unavailable')):
            result=c.collect_one('fear',{},dt.datetime(2026,10,2,tzinfo=c.UTC))
        self.assertEqual(result['status'],'error')
        self.assertNotIn('value',result)

if __name__=='__main__': unittest.main()
