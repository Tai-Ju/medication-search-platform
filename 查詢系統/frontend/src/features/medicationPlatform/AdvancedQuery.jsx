import { useState } from 'react';

import { ADV_FIELDS, HISTORY_KEY, readHistory } from './queryHistory';

/** R05：PubMed 式進階查詢——欄位選單＋條件、AND／OR／NOT、可編輯查詢框、查詢歷史 */
const EXAMPLES = [
  ['兩類一起查', 'C09A,J01[ATC]'],
  ['排除其中一類', 'J01[ATC] NOT J01X[ATC]'],
  ['ACEI 排除 captopril', '(C09A[ATC] OR C09C[ATC]) NOT C09AA01[ATC]'],
  ['成分＋分類', 'metformin[ING] AND A10*[ATC]'],
  ['任一成分', 'metformin,sitagliptin[ING]'],
];

function term(field, value) {
  const v = value.trim();
  if (!v) return '';
  const tag = ADV_FIELDS.find((f) => f[0] === field)?.[2] || 'ALL';
  return `${/\s/.test(v) ? `"${v.replace(/"/g, '')}"` : v}[${tag}]`;
}

export default function AdvancedQuery({ value, onChange, onRun }) {
  const [field, setField] = useState('atc');
  const [text, setText] = useState('');
  const [history, setHistory] = useState(readHistory);

  const add = (op) => {
    const t = term(field, text);
    if (!t) return;
    const cur = value.trim();
    onChange(cur ? `${/\s(OR)\s/i.test(cur) && op !== 'OR' ? `(${cur})` : cur} ${op} ${t}` : (op === 'NOT' ? `NOT ${t}` : t));
    setText('');
  };

  const combine = (q, op) => {
    const cur = value.trim();
    onChange(cur ? `(${cur}) ${op} (${q})` : q);
  };

  return (
    <div className="adv card">
      <div className="adv-row">
        <select value={field} onChange={(e) => setField(e.target.value)} aria-label="欄位">
          {ADV_FIELDS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <input
          className="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') add('AND'); }}
          placeholder={field === 'atc' ? '例：C09A、J01*（* 表示底下全部）' : '輸入條件'}
        />
        <button type="button" className="btn sm sec" onClick={() => add('AND')}>AND</button>
        <button type="button" className="btn sm sec" onClick={() => add('OR')}>OR</button>
        <button type="button" className="btn sm sec" onClick={() => add('NOT')}>NOT</button>
      </div>
      <div className="adv-ex">
        <span className="hint">試試看：</span>
        {EXAMPLES.map(([label, q]) => (
          <button type="button" key={q} className="btn sm sec" title={q} onClick={() => onRun(q)}>{label}</button>
        ))}
      </div>
      <label className="adv-box">
        <span className="hint">查詢框（可直接修改）</span>
        <textarea
          rows={2}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="(C09A[ATC] OR C09C[ATC]) NOT C09AA01[ATC]"
        />
      </label>
      <div className="row-actions">
        <button type="button" className="btn pri" onClick={onRun} disabled={!value.trim()}>搜尋</button>
        <button type="button" className="btn sec" onClick={() => onChange('')}>清空查詢框</button>
        <span className="hint">欄位寫在詞後面的中括號：[ATC] [NAME] [ING] [NHI] [LIC] [VENDOR] [ALL]。逗號、頓號分開＝任一符合（C09A,J01[ATC]）；空白相鄰＝都要符合；括號先算。</span>
      </div>
      {history.length ? (
        <div className="adv-hist">
          <div className="hint">查詢歷史（這台電腦，最近 20 筆）</div>
          <table>
            <tbody>
              {history.map((h) => (
                <tr key={h.q}>
                  <td className="code">{h.q}</td>
                  <td>{Number(h.total || 0).toLocaleString()} 筆</td>
                  <td className="acts">
                    <button type="button" className="btn sm sec" onClick={() => onChange(h.q)}>使用</button>
                    <button type="button" className="btn sm sec" onClick={() => combine(h.q, 'AND')}>AND</button>
                    <button type="button" className="btn sm sec" onClick={() => combine(h.q, 'OR')}>OR</button>
                    <button type="button" className="btn sm sec" onClick={() => combine(h.q, 'NOT')}>NOT</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            className="btn sm sec"
            onClick={() => { try { localStorage.removeItem(HISTORY_KEY); } catch { /* 略 */ } setHistory([]); }}
          >清除歷史</button>
        </div>
      ) : null}
    </div>
  );
}
