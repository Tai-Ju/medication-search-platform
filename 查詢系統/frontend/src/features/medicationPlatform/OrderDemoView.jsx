import { useEffect, useMemo, useState } from 'react';
import { medApi } from './api';
import { shareBase } from './labels';

// 示範處方：真實藥品代碼，病人為虛構
const ORDERS = [
  ['ACT', 'BC26476100', 1, 'T', 'QD AM', 'PO'],
  ['ACT', 'BC25413100', 1, 'T', 'QD AM', 'PO'],
  ['ACT', 'AC60560100', 1, 'T', 'TID', 'PO'],
  ['HOL', 'BC25481100', 1, 'T', 'BID', 'PO'],
  ['ACT', 'BC25792100', 1, 'T', 'BID', 'PO'],
  ['ACT', 'AC55902100', 1, 'T', 'BID AC', 'PO'],
  ['ACT', 'AC47444100', 1, 'T', 'TID', 'PO'],
  ['ACT', 'BC24273100', 1, 'T', 'QD AM AC', 'PO'],
  ['ACT', 'BC22889100', 0.5, 'T', 'QD PM', 'PO'],
  ['ACT', 'A032320100', 1, 'T', 'PRN Q6H', 'PO'],
  ['ACT', 'BC24321209', 1, 'V', 'Q12H', 'IVD'],
];

export default function OrderDemoView({ meta }) {
  const [check, setCheck] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    medApi.check(ORDERS.map((o) => o[1])).then(setCheck).catch((e) => setError(e.message));
  }, []);

  const byKey = useMemo(() => new Map((check?.items || []).map((x) => [x.key, x])), [check]);
  const dupOf = useMemo(() => {
    const map = new Map();
    for (const g of check?.duplicates || []) for (const k of g.keys) map.set(k, g.level === 5 ? '同成分重複' : '同類重複');
    return map;
  }, [check]);
  const unmapped = new Set(check?.unmapped || []);
  const base = shareBase(meta);

  return (
    <>
      <p className="lead">
        模擬院內開單／用藥紀錄畫面（參考一般醫院 HIS 版面，病人為虛構）。<b>點藥品名稱</b>就在新分頁打開平台的藥品詳細頁，
        開單系統只要組出 <code>{base}/medication/&#123;健保代碼&#125;</code>。重複提示由 <code>POST /api/medication/check</code> 回傳。
      </p>
      {error ? <div className="todo">讀取失敗：{error}</div> : null}
      <div className="his">
        <div className="bar"><span>示範病人 A</span><span>DEMO-0001</span><span>M</span><span>64 歲</span><span>62 kg</span><span className="al">過敏</span></div>
        <div className="tabs"><span>開立醫令</span><span>報告查詢</span><span className="on">用藥紀錄</span><span>檢查紀錄</span><span>TPR_Sheet</span></div>
        <table>
          <thead>
            <tr><th style={{ width: 120 }}>警示</th><th>囑型</th><th>健保代碼</th><th>藥品名稱（點擊開啟詳細頁）</th><th>劑量</th><th>單位</th><th>頻率</th><th>途徑</th></tr>
          </thead>
          <tbody>
            {ORDERS.map((o) => {
              const d = byKey.get(o[1]);
              return (
                <tr key={o[1]} className={o[0] === 'HOL' ? 'hold' : ''}>
                  <td>
                    {dupOf.has(o[1]) ? <span className="ico dup">{dupOf.get(o[1])}</span> : null}
                    {unmapped.has(o[1]) ? <span className="ico map">未對映</span> : null}
                  </td>
                  <td>{o[0]}</td>
                  <td><span className="code">{o[1]}</span></td>
                  <td>
                    <a href={`/medication/${o[1]}`} target="_blank" rel="noreferrer">{o[0] === 'HOL' ? '<HOLD> ' : ''}{d?.name_en || o[1]}</a>
                    <br /><span className="sub">{d?.name_zh || (check ? '主檔找不到這個代碼' : '')}</span>
                  </td>
                  <td>{o[2]}</td><td>{o[3]}</td><td>{o[4]}</td><td>{o[5]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="alerts">
          {(check?.duplicates || []).map((g) => (
            <div key={`${g.level}-${g.atc}`}>
              <span className="ico dup">{g.level === 5 ? '同成分重複' : '同類重複'}</span>{' '}
              {g.keys.map((k) => byKey.get(k)?.name_en || k).join('、')} 同屬 ATC <b>{g.atc}</b>（{g.name}，第 {g.level} 層），可能為治療重複。
            </div>
          ))}
          {(check?.unmapped || []).map((k) => (
            <div key={k} className="warn"><span className="ico map">未對映</span> {byKey.get(k)?.name_en || k} 尚未對到 RxNorm 國際代碼，需人工確認。</div>
          ))}
          {check ? <div className="note">{check.note}</div> : null}
        </div>
      </div>
      <div className="flow">
        <div><b>1. 醫師在開單畫面</b>點藥品名稱</div>
        <div><b>2. 開單系統組網址</b><code>/medication/&#123;健保代碼&#125;</code></div>
        <div><b>3. 平台查藥物字典</b>許可證＋健保＋WHO ATC＋RxNorm</div>
        <div><b>4. 顯示藥品詳細頁</b>或給系統用 FHIR Medication API</div>
      </div>
    </>
  );
}
