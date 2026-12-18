import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { TOUR_SAMPLE } from './caseSample';
import { downloadCaseRows, previewCaseFile, previewCaseText } from './api';

const ACCEPT = '.docx,.doc,.xlsx,.xls,.csv,.txt,.pdf';
const TEMPLATE = `${import.meta.env.BASE_URL || '/'}案件藥品清單_匯入範例.xlsx`;
const STATUS_CLASS = { 採用: 'ok', 需確認: 'warn', 未採用: 'off' };

function itemKey(row, i) { return `${row.line}-${i}`; }

const STEPS = ['放檔案', '系統讀出 ATC', '你確認', '產生清單'];

/** 四步驟進度：撈藥之前一定先給 CM 確認 */
function Steps({ now }) {
  return (
    <ol className="cf-steps">
      {STEPS.map((t, i) => (
        <li key={t} className={i + 1 < now ? 'done' : i + 1 === now ? 'now' : ''}>
          <b>{i + 1}</b>{t}
        </li>
      ))}
    </ol>
  );
}

const PROMISE = '撈藥前一定先給你確認：看得懂的直接列出，不確定的標黃色，看不懂的標灰色，不會略過任何寫法。';

const EXAMPLES = [
  ['C09A', 'C09A 底下全部'],
  ['C09AA01~C09AA05', '5 個代碼（C09AA01 到 C09AA05）'],
  ['J01（排除 J01X）', 'J01，扣掉 J01X 底下的藥'],
  ['C09*A01 或 C09xA01', 'C09AA01、C09BA01…（* 和小寫 x 都代表任一字）'],
  ['舊版N03AX12', '舊代碼也一併撈取'],
  ['N05BA（抗焦慮）', 'N05BA，括號當備註'],
  ['n03ag01（小寫）', '需確認：轉成 N03AG01'],
  ['n03ax09（小寫有 x）', '需確認：x 當任一字，依字典展開（N03AX09）'],
  ['NO3AX09（字母 O）', '需確認：可能是 N03AX09，不自動替換'],
  ['J05AExx', 'J05AE 底下全部（結尾的 x 同 *）'],
];

/** 收合的「系統怎麼讀你的寫法」對照表 */
function ReadingRules() {
  return (
    <details className="cf-rules">
      <summary>系統怎麼讀你的寫法</summary>
      <table>
        <thead><tr><th>你寫的</th><th>系統讀成</th></tr></thead>
        <tbody>
          {EXAMPLES.map(([a, b]) => <tr key={a}><td className="code">{a}</td><td>{b}</td></tr>)}
        </tbody>
      </table>
      <ul className="hint cf-notes">
        <li>多個代碼用逗號、頓號、分號、空白或換行分開；現行與歷史 ATC 寫在同一格。</li>
        <li>IFR 會先「接受全部修訂」，再讀表頭有 ATC 的藥品表與內文的 ATC。</li>
      </ul>
    </details>
  );
}

/** 一列的 ATC code 文字：採用的納入代碼＋「排除」後面接採用的排除代碼 */
function atcText(row, decide) {
  const inc = [];
  const exc = [];
  row.items.forEach((it, i) => {
    if (!decide[itemKey(row, i)]) return;
    const codes = it.codes.length ? it.codes.map((c) => c.code) : (it.code ? [it.code] : []);
    (it.role === '排除' ? exc : inc).push(...codes);
  });
  const uniq = (a) => [...new Set(a)];
  return inc.length ? `${uniq(inc).join(' ')}${exc.length ? ` 排除 ${uniq(exc).join(' ')}` : ''}` : '';
}

function Preview({ data, caseNo, setCaseNo, say, onBack }) {
  const [rows, setRows] = useState(data.rows);
  const [decide, setDecide] = useState(() => {
    const d = {};
    data.rows.forEach((row) => row.items.forEach((it, i) => { d[itemKey(row, i)] = it.status === '採用'; }));
    return d;
  });
  const [keep, setKeep] = useState(() => Object.fromEntries(data.rows.map((r) => [r.line, true])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [only, setOnly] = useState('');
  const [made, setMade] = useState('');
  // 直接在畫面上修改一列（不用回原始檔）：改完重新解讀這一列
  const [edit, setEdit] = useState(null);
  const [saving, setSaving] = useState(false);

  const startEdit = (r) => setEdit({ line: r.line, category: r.category, name: r.name, raw: r.raw, nhi: (r.nhi_codes || []).join(' '), isNew: false });
  const addRow = () => {
    const line = Math.max(0, ...rows.map((r) => r.line)) + 1;
    setEdit({ line, category: '', name: '', raw: '', nhi: '', isNew: true });
  };
  const saveEdit = async () => {
    const raw = edit.raw.trim();
    const nhi = edit.nhi.split(/[\s,，、;；]+/).filter(Boolean);
    if (!raw && !nhi.length) { setError('ATC 和健保代碼至少要填一個。'); return; }
    setSaving(true); setError('');
    try {
      let items = [];
      if (raw) {
        const r = await previewCaseText(`${edit.name.trim() || '修改'}: ${raw}`, caseNo.trim() || data.case);
        items = r.rows?.[0]?.items || [];
        if (!items.length) { setError(`「${raw}」裡讀不到 ATC 代碼，請確認寫法。`); setSaving(false); return; }
      }
      const name = edit.name.trim() || edit.category.trim() || '（未命名）';
      const row = {
        line: edit.line, category: edit.category.trim(), name, raw, nhi_codes: nhi, items, edited: true,
        sheet: edit.category.trim() || name, note: edit.isNew ? 'CM 新增' : 'CM 在確認畫面修改',
      };
      setRows((list) => (edit.isNew ? [...list, row] : list.map((x) => (x.line === edit.line ? row : x))));
      setDecide((d) => {
        const next = { ...d };
        Object.keys(next).filter((k) => k.startsWith(`${edit.line}-`)).forEach((k) => delete next[k]);
        items.forEach((it, i) => { next[itemKey(row, i)] = it.status === '採用'; });
        return next;
      });
      setKeep((k) => ({ ...k, [edit.line]: true }));
      setEdit(null);
      say(edit.isNew ? '已新增一列' : '已更新這一列');
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const stats = useMemo(() => {
    const all = rows.flatMap((r) => r.items);
    return {
      rows: rows.length,
      ok: all.filter((it) => it.status === '採用').length,
      warn: all.filter((it) => it.status === '需確認').length,
      off: all.filter((it) => it.status === '未採用').length,
    };
  }, [rows]);

  const pending = rows.some((r) => keep[r.line] && r.items.some((it, i) => it.status === '需確認' && decide[itemKey(r, i)] === undefined));

  const run = async () => {
    const out = rows.filter((r) => keep[r.line]).map((r) => ({
      類別: r.category,
      英文名稱: r.name,
      'ATC code': atcText(r, decide),
      健保代碼: (r.nhi_codes || []).join(' '),
      備註: r.note,
      工作表名稱: r.sheet,
    })).filter((r) => r['ATC code'] || r.健保代碼);
    if (!out.length) return setError('沒有要撈的列。');
    setBusy(true); setError(''); setMade('');
    try {
      const name = await downloadCaseRows(out, caseNo.trim() || data.case, data.source);
      setMade(name);
      say(`已下載 ${name}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
    return null;
  };

  return (
    <div className="card sec cm-confirm">
      <Steps now={made ? 5 : busy ? 4 : 3} />
      <h3>系統讀到的 ATC（{data.source}）</h3>
      <div className="cf-promise">{PROMISE}</div>
      <div className="cm-stats">
        {[
          ['', `全部 ${stats.rows} 列`, ''],
          ['採用', `採用 ${stats.ok}`, 'st-ok', stats.ok],
          ['需確認', `需確認 ${stats.warn}`, 'st-warn', stats.warn],
          ['未採用', `未採用 ${stats.off}`, 'st-off', stats.off],
        ].map(([k, label, cls, n]) => (
          <button
            type="button"
            key={label}
            className={`chip cm-filter ${cls} ${only === k ? 'on' : ''}`}
            disabled={k !== '' && !n}
            title={k === '' ? '顯示全部' : n ? `只看有「${k}」的列` : `沒有${k}的項目`}
            onClick={() => setOnly(only === k ? '' : k)}
          >{label}</button>
        ))}
        <span className="hint">字典更新至 {data.as_of}；{data.who_version}</span>
      </div>
      <ReadingRules />
      <p className="hint">
        要改某一列不用回原始檔，按該列的「✎ 修改」；漏掉的類別按表格下方「＋ 新增一列」。每個代碼後面是撈到的健保藥品數。黃色「需確認」請點選決定要不要撈；灰色「未採用」是系統看不懂或不是 ATC 的寫法，點一下可改成採用。
        取消左邊勾選＝整列不撈。
      </p>
      <div className="cm-table">
        <table>
          <thead>
            <tr><th /><th>類別／藥名</th><th>IFR 原文</th><th>系統解讀（點代碼切換採用）</th><th>撈取</th></tr>
          </thead>
          <tbody>
            {[...rows, ...(edit?.isNew ? [{ line: edit.line, items: [], isDraft: true }] : [])]
              .filter((r) => r.isDraft || !only || r.items.some((it) => it.status === only)).map((r) => (edit && edit.line === r.line ? (
              <tr key={r.line} className="cm-edit">
                <td />
                <td>
                  <input className="text" value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} placeholder="類別（例：ACEI）" />
                  <input className="text" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="英文名稱" />
                </td>
                <td>
                  <textarea rows={2} value={edit.raw} onChange={(e) => setEdit({ ...edit, raw: e.target.value })} placeholder="ATC code（例：C09C 排除 C09CA01）" />
                  <input className="text" value={edit.nhi} onChange={(e) => setEdit({ ...edit, nhi: e.target.value })} placeholder="健保代碼（選填）" />
                </td>
                <td colSpan={2}>
                  <div className="row-actions">
                    <button type="button" className="btn sm pri" disabled={saving} onClick={saveEdit}>{saving ? '解讀中…' : '儲存並重新解讀'}</button>
                    <button type="button" className="btn sm sec" disabled={saving} onClick={() => { setEdit(null); setError(''); }}>取消</button>
                  </div>
                  <div className="hint">只改這次的清單，不會動到原始檔；改過的列在 zip 的 medication.xlsx 備註會寫「CM 在確認畫面修改」。</div>
                </td>
              </tr>
            ) : (
              <tr key={r.line} className={keep[r.line] ? '' : 'dim'}>
                <td><input type="checkbox" checked={!!keep[r.line]} onChange={(e) => setKeep({ ...keep, [r.line]: e.target.checked })} /></td>
                <td>
                  <div className="cat">{r.category}</div><b>{r.name}</b>
                  {r.edited ? <span className="tag cm-edited">已修改</span> : null}
                  <div className="hint">{r.note}</div>
                  <button type="button" className="cm-edit-btn" disabled={!!edit} onClick={() => startEdit(r)}>✎ 修改</button>
                </td>
                <td className="raw">{r.raw}</td>
                <td>
                  {r.items.map((it, i) => {
                    const k = itemKey(r, i);
                    const on = !!decide[k];
                    const n = it.codes.reduce((s, c) => s + (c.n || 0), 0);
                    return (
                      <button
                        type="button"
                        key={k}
                        className={`atc-chip st-${STATUS_CLASS[it.status]} ${on ? 'on' : 'off'} ${it.role === '排除' ? 'ex' : ''}`}
                        title={[it.kind, it.msg, it.codes.map((c) => `${c.code} ${c.name}`).join('、')].filter(Boolean).join('｜')}
                        onClick={() => setDecide({ ...decide, [k]: !on })}
                      >
                        {it.role === '排除' ? '排除 ' : ''}{it.code || it.raw}
                        {it.codes.length > 1 ? `（${it.codes.length} 碼）` : ''}
                        <small>{it.role === '排除' ? '' : ` ${n.toLocaleString()}`}</small>
                        {it.status !== '採用' ? <em>{it.msg || it.status}</em> : null}
                      </button>
                    );
                  })}
                  {(r.nhi_codes || []).map((c) => <span key={c} className="atc-chip st-ok on">健保 {c}</span>)}
                </td>
                <td className="code">{keep[r.line] ? ([atcText(r, decide), ...(r.nhi_codes || []).map((c) => `健保 ${c}`)].filter(Boolean).join(' ') || '—') : '不撈'}</td>
              </tr>
            )))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn sm sec cm-add" disabled={!!edit} onClick={addRow}>＋ 新增一列</button>
      <dl className="kv" style={{ marginTop: 12 }}>
        <dt>案件編號</dt>
        <dd><input className="text" value={caseNo} onChange={(e) => setCaseNo(e.target.value)} placeholder={data.case} /></dd>
      </dl>
      <div className="row-actions" style={{ marginTop: 12 }}>
        <button type="button" className="btn sec" onClick={onBack}>‹ 換檔案</button>
        <button type="button" className="btn pri" disabled={busy || pending} onClick={run}>
          {busy ? '產生中，約 20 秒到 2 分鐘…' : '確認，產生藥品清單（zip）'}
        </button>
      </div>
      {made ? (
        <div className="okbox cf-made">
          <b>✓ 已產生 {made}</b>
          <span>在瀏覽器的下載資料夾。解開後把「案號_藥品清單_日期.xlsx」交給統計部，先看「說明」分頁。</span>
          <button type="button" className="btn sm sec" onClick={onBack}>再做一份</button>
        </div>
      ) : null}
      {error ? <div className="todo" style={{ marginTop: 10 }}>{error}</div> : null}
    </div>
  );
}

export default function CaseFileView({ say }) {
  const [mode, setMode] = useState('file');
  const [file, setFile] = useState(null);
  const [text, setText] = useState('');
  const [caseNo, setCaseNo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [sp] = useSearchParams();
  const sample = sp.get('sample') === '1';

  // 使用教學：網址帶 sample=1 時自動讀入範例清單，直接進到確認畫面
  useEffect(() => {
    if (!sample) {
      setData((d) => (d?.isSample ? null : d));
      return undefined;
    }
    let alive = true;
    previewCaseText(TOUR_SAMPLE, '範例')
      .then((r) => { if (alive) setData({ ...r, isSample: true, source: '範例清單（使用教學）' }); })
      .catch((e) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [sample]);

  const pick = (f) => {
    setFile(f || null);
    setError('');
    const m = f?.name.match(/[A-Z]{2,4}\d{6}/);
    if (m && !caseNo) setCaseNo(m[0]);
  };

  const read = async () => {
    setBusy(true); setError('');
    try {
      const r = mode === 'file' ? await previewCaseFile(file, caseNo.trim()) : await previewCaseText(text, caseNo.trim());
      if (!r.rows?.length) throw new Error('沒有讀到任何 ATC 代碼。');
      setData(r);
      if (!caseNo) setCaseNo(r.case || '');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (data) return <div className="dgrid one"><Preview data={data} caseNo={caseNo} setCaseNo={setCaseNo} say={say} onBack={() => setData(null)} /></div>;

  const ready = mode === 'file' ? !!file : !!text.trim();
  return (
    <div className="dgrid">
      <div className="card sec">
        <Steps now={busy ? 2 : 1} />
        <h3>案件藥品清單（IFR → 統計部用的藥品清單）</h3>
        <div className="cf-how">
          <div><b>有 IFR</b><span>Word 檔直接放進來</span></div>
          <div><b>自己整理</b><span>用 <a href={TEMPLATE} download>匯入範例（Excel）</a>，填英文名稱、ATC code</span></div>
          <div><b>只有代碼</b><span>選「貼上文字」</span></div>
        </div>
        <div className="seg" role="tablist">
          <button type="button" className={`btn sm ${mode === 'file' ? 'pri' : 'sec'}`} onClick={() => setMode('file')}>上傳檔案</button>
          <button type="button" className={`btn sm ${mode === 'text' ? 'pri' : 'sec'}`} onClick={() => setMode('text')}>貼上文字</button>
        </div>
        {mode === 'file' ? (
          <label
            className="drop"
            style={{ marginTop: 10 }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files?.[0]); }}
          >
            <input type="file" accept={ACCEPT} onChange={(e) => pick(e.target.files?.[0])} />
            {file ? <><b>{file.name}</b><span className="hint">{(file.size / 1024).toFixed(0)} KB，點這裡換檔</span></>
              : <><b>把 IFR 或藥品清單拖到這裡</b><span className="hint">Word（.docx .doc）、Excel（.xlsx .xls）、CSV、TXT、PDF（文字型）</span></>}
          </label>
        ) : (
          <textarea
            className="paste"
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'一行一類，類別和代碼用冒號或 Tab 分開，例：\nACEI: C09A C09B\n抗生素: J01 排除 J01X\nLamotrigine\tN03AX09'}
          />
        )}
        <dl className="kv" style={{ marginTop: 12 }}>
          <dt>案件編號</dt>
          <dd><input className="text" value={caseNo} onChange={(e) => setCaseNo(e.target.value)} placeholder="空白時從檔名或 IFR 內文抓，例：CASE002" /></dd>
        </dl>
        <div className="row-actions" style={{ marginTop: 12 }}>
          <button type="button" className="btn pri cf-read-btn" disabled={!ready || busy} onClick={read}>{busy ? '讀取中…' : '讀取 ATC，下一步確認'}</button>
        </div>
        {error ? <div className="todo" style={{ marginTop: 10 }}>{error}</div> : null}
      </div>
      <div className="card sec cf-zip">
        <h4>產生的 zip 有三個檔</h4>
        <div className="cf-files">
          <div><b>藥品清單</b><span>交給統計部，先看「說明」分頁</span></div>
          <div><b>medication</b><span>這次送查的列</span></div>
          <div><b>維護檔</b><span>不要的代碼改 N，放回來重跑</span></div>
        </div>
        <h4 style={{ marginTop: 16 }}>撈取規則</h4>
        <ul className="cf-rules-short">
          <li><b>只比對 ATC</b>：食藥署主要、健保、食藥署次要，任一符合就納入</li>
          <li>
            <b>排除</b>：「排除」後面的代碼（含底下全部）會扣掉
            <div className="cf-ex">
              例：<code>J01 排除 J01X</code> → 撈 J01 開頭的藥，扣掉 J01X 開頭的。
              藥品有多個 ATC 時，全部都在 J01X 內才扣；若另有 J01CA04 這類不在 J01X 的代碼就保留。
            </div>
          </li>
          <li><b>健保代碼</b>：直接納入</li>
        </ul>
        <ReadingRules />
      </div>
    </div>
  );
}
