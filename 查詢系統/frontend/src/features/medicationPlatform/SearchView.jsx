import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { medApi, downloadAcademic } from './api';
import StatusTags from './StatusTags';
import FavStar from './FavStar';
import AdvancedQuery from './AdvancedQuery';
import { pushHistory } from './queryHistory';
import { copyText, detailUrl } from './labels';

const FIELDS = [
  ['all', 'All Field'],
  ['name', '品名'],
  ['ing', '成分'],
  ['atc', 'ATC'],
  ['nhi', '健保代碼'],
  ['lic', '許可證字號'],
  ['vendor', '藥商／製造廠'],
];
const PAGE_SIZE = 50;

function readParams(sp) {
  return {
    q: sp.get('q') || '',
    field: sp.get('field') || 'all',
    atc: sp.get('atc') || '',
    onlyActive: sp.get('active') !== '0',
    onlyPaid: sp.get('paid') === '1',
    form: sp.get('form') || '',
    route: sp.get('route') || '',
    page: Number(sp.get('page') || 1),
    sel: sp.get('sel') || '',
  };
}

function toSearchParams(p) {
  const out = {};
  if (p.q) out.q = p.q;
  if (p.field && p.field !== 'all') out.field = p.field;
  if (p.atc) out.atc = p.atc;
  if (!p.onlyActive) out.active = '0';
  if (p.onlyPaid) out.paid = '1';
  if (p.form) out.form = p.form;
  if (p.route) out.route = p.route;
  if (p.page > 1) out.page = String(p.page);
  if (p.sel) out.sel = p.sel;
  return out;
}

function AtcTree({ nodes, selected, onlyActive, onPick }) {
  const children = useMemo(() => {
    const map = new Map();
    for (const n of nodes) {
      const list = map.get(n.parent) || [];
      list.push(n);
      map.set(n.parent, list);
    }
    return map;
  }, [nodes]);

  const render = (parent) => {
    const kids = (children.get(parent) || []).filter((n) => n.count > 0);
    if (!kids.length) return null;
    return (
      <ul>
        {kids.map((n) => {
          const open = selected && selected.startsWith(n.code) && selected !== '';
          const count = onlyActive ? n.active : n.count;
          return (
            <li key={n.code}>
              <div className={`n ${selected === n.code ? 'sel' : ''}`} onClick={() => onPick(selected === n.code ? n.parent : n.code)}>
                <span className="code">{n.code}</span>
                <span className="nm">{n.name}</span>
                <span className="cnt">{count.toLocaleString()}</span>
              </div>
              {open ? render(n.code) : null}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <div className="tree">
      <div className={`n ${!selected ? 'sel' : ''}`} onClick={() => onPick('')}><b>全部 ATC</b></div>
      {nodes.length ? render('') : <div className="hint">分類樹載入中…</div>}
    </div>
  );
}

function QuickView({ item, meta, basket, favs, say }) {
  if (!item) return <div className="empty">請先從搜尋結果選擇一筆藥品</div>;
  const url = detailUrl(meta, item.key);
  return (
    <>
      <div className="kick">QUICK VIEW</div>
      <h3 className="title-fav">{item.name_zh || item.name_en} <FavStar favs={favs} d={item} say={say} /></h3>
      <div className="en">{item.name_en}</div>
      <div className="tags"><StatusTags d={item} /></div>
      <dl className="kv">
        <dt>健保代碼</dt><dd>{item.nhi_code ? <span className="code">{item.nhi_code}</span> : <span className="tag t-gray">無（自費或非健保）</span>}</dd>
        <dt>許可證字號</dt><dd>{item.license_no || '—'}</dd>
        <dt>成分含量</dt><dd>{item.ingredient || '—'}</dd>
        <dt>ATC</dt><dd>{item.atc ? <><span className="code">{item.atc}</span> {item.atc_name}</> : '—'}</dd>
        <dt>劑型</dt><dd>{item.dosage_form || '—'}（{item.route}）</dd>
        <dt>健保價</dt><dd>{item.nhi_price ? `${item.nhi_price} 元` : '—'}</dd>
        <dt>藥商</dt><dd>{item.applicant || '—'}</dd>
      </dl>
      <div className="urlbar">
        <span title={url}>{url}</span>
        <button type="button" className="btn sm sec" onClick={async () => say((await copyText(url)) ? '已複製連結' : url)}>複製</button>
      </div>
      <div className="row-actions">
        <Link className="btn pri" to={`/medication/${encodeURIComponent(item.key)}`}>開啟完整詳細頁 →</Link>
        <button type="button" className="btn sec" onClick={() => basket.toggle(item)}>
          {basket.has(item.key) ? '✓ 已在匯出清單' : '＋ 加入匯出清單'}
        </button>
      </div>
    </>
  );
}

export default function SearchView({ meta, basket, favs, say }) {
  const navigate = useNavigate();
  const [sp, setSp] = useSearchParams();
  const p = readParams(sp);
  const [draft, setDraft] = useState(p.q);
  const [draftField, setDraftField] = useState(p.field);
  const [tree, setTree] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setDraft(p.q); setDraftField(p.field); }, [p.q, p.field]);
  useEffect(() => { medApi.atcTree().then((r) => setTree(r.data || [])).catch(() => setTree([])); }, []);

  // 進階查詢面板：網址帶 adv=1（例：使用教學）時預設展開；自己按過按鈕就照按的
  const [advState, setAdv] = useState(null);
  const adv = advState === null ? sp.get('adv') === '1' : advState;
  const searchKey = JSON.stringify({ ...p, sel: '' });
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    medApi.search({
      q: p.q, field: p.field, atc: p.atc, onlyActive: p.onlyActive, onlyPaid: p.onlyPaid,
      form: p.form, route: p.route, page: p.page, pageSize: PAGE_SIZE,
    })
      .then((r) => {
        if (!alive) return;
        setResult(r);
        if (p.q && p.page === 1 && r.query?.expression) pushHistory(r.query.expression, r.total);
      })
      .catch((e) => { if (alive) { setError(e.message); setResult(null); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey]);

  const update = (patch, keepPage = false) => {
    const next = { ...p, ...patch };
    if (!keepPage) next.page = 1;
    if (!('sel' in patch)) next.sel = keepPage ? p.sel : '';
    setSp(toSearchParams(next));
  };

  const items = result?.items || [];
  const selected = items.find((x) => x.key === p.sel) || items[0] || null;
  const pages = result?.total ? Math.ceil(result.total / (result.pageSize || PAGE_SIZE)) : 0;
  const inBasket = useMemo(() => new Set(basket.items.map((x) => x.key)), [basket.items]);
  const allOnPage = items.length > 0 && items.every((x) => inBasket.has(x.key));
  // 全選全部頁：記住這次條件選到的代碼，換條件就重來
  const [picked, setPicked] = useState({ key: '', keys: [] });
  const [picking, setPicking] = useState(false);
  const pickedKeys = picked.key === searchKey ? picked.keys : [];
  const allPages = pickedKeys.length > 0 && pickedKeys.every((k) => inBasket.has(k));
  const toggleAllPages = async (on) => {
    if (!on) { basket.removeMany(pickedKeys); return; }
    setPicking(true);
    try {
      const r = await medApi.searchKeys({ q: p.q, field: p.field, atc: p.atc, onlyActive: p.onlyActive, onlyPaid: p.onlyPaid, form: p.form, route: p.route });
      basket.addMany(r.items);
      setPicked({ key: searchKey, keys: r.items.map((x) => x.key) });
      say(`已把全部 ${r.items.length.toLocaleString()} 筆加入匯出清單${r.capped ? `（上限 ${r.items.length.toLocaleString()} 筆）` : ''}`);
    } catch (e) {
      say(`全選失敗：${e.message}`);
    } finally {
      setPicking(false);
    }
  };
  const forms = meta?.forms || [];

  const run = () => update({ q: draft.trim(), field: draftField });

  const [busy, setBusy] = useState(false);
  const exportAll = async () => {
    if (!p.q && !p.atc) return say('學術部格式要有關鍵字、查詢式或 ATC 分類');
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const caseNo = window.prompt('案件編號（檔名會用它，例：CASE002）', `平台查詢_${stamp}`);
    if (caseNo === null) return;
    setBusy(true);
    say('產生中，約 20–60 秒…');
    try {
      const name = await downloadAcademic(
        { q: p.q, field: p.field, atc: p.atc, onlyActive: p.onlyActive, onlyPaid: p.onlyPaid, form: p.form, route: p.route },
        caseNo.trim(),
      );
      say(`已下載 ${name}`);
    } catch (e) {
      say(`匯出失敗：${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="search">
        <span className="ico">🔎</span>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') run(); }}
          placeholder="品名、成分、ATC、健保代碼或許可證字號；也可寫查詢式（例：metformin[ING] AND A10*[ATC]）"
        />
        <select value={draftField} onChange={(e) => setDraftField(e.target.value)}>
          {FIELDS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <button type="button" className="btn pri" onClick={run}>搜尋</button>
        <button type="button" className="btn sec" onClick={() => { setDraft(''); setSp({}); }}>清除</button>
        <button type="button" className={`btn sec ${adv ? 'on' : ''}`} onClick={() => setAdv(!adv)}>進階查詢</button>
      </div>
      <div className="search-hint">
        大小寫都可以；中文、英文都能查。用空白分開多個字會一起比對（例：metformin 500）；只放幾個 ATC 代碼時是「任一符合」（例：C09A C09C）。
        比對三個來源的 ATC：食藥署主要 ATC、健保 ATC、食藥署次要 ATC，和學術部 Excel 撈藥範圍一樣。
        {result?.query?.expression ? <> 系統解讀：<span className="code">{result.query.expression}</span></> : null}
      </div>
      {adv ? <AdvancedQuery value={draft} onChange={setDraft} onRun={(q) => { const text = typeof q === 'string' ? q : draft; setDraft(text); setAdv(true); update({ q: text.trim(), field: 'all' }); }} /> : null}

      <div className="filters">
        <label><input type="checkbox" checked={p.onlyActive} onChange={(e) => update({ onlyActive: e.target.checked })} /> 只看許可證有效</label>
        <label><input type="checkbox" checked={p.onlyPaid} onChange={(e) => update({ onlyPaid: e.target.checked })} /> 只看健保給付中</label>
        <label>劑型
          <select value={p.form} onChange={(e) => update({ form: e.target.value })}>
            <option value="">全部</option>
            {forms.map((f) => <option key={f.name} value={f.name}>{f.name}（{f.count.toLocaleString()}）</option>)}
          </select>
        </label>
        <label>給藥途徑
          <select value={p.route} onChange={(e) => update({ route: e.target.value })}>
            <option value="">全部</option>
            {(meta?.routes || ['口服', '注射', '外用', '其他']).map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <button
          type="button"
          className="btn sm sec"
          onClick={exportAll}
          disabled={busy || !result?.total}
          title="和學術部交付檔同格式：input目錄、說明、類別工作表（每個健保價格版本一列＋成分寬表）、名稱不符排除；另附送查列與維護檔，打包成 zip"
        >
          {busy ? '產生中…' : '⬇ 匯出目前條件全部（學術部格式）'}
        </button>
        <span className="note">
          主檔：藥物字典 {meta ? meta.total.toLocaleString() : '…'} 筆（含自費、已註銷）· 許可證有效 {meta ? meta.active.toLocaleString() : '…'} · 健保給付中 {meta ? meta.paid.toLocaleString() : '…'}
        </span>
      </div>

      <div className="cols">
        <div className="card">
          <div className="kick">CLASSIFICATION TREE</div>
          <h3>WHO ATC 分類</h3>
          <div className="step">Step 1 · 依藥理分類縮小範圍</div>
          <AtcTree nodes={tree} selected={p.atc} onlyActive={p.onlyActive} onPick={(atc) => update({ atc })} />
        </div>

        <div className="card">
          <div className="res-head">
            <div>
              <div className="kick">SEARCH RESULTS</div>
              <h3>藥品{p.atc ? <span className="code" style={{ marginLeft: 8 }}>{p.atc}</span> : null}</h3>
              <div className="step">Step 2 · 點一筆看摘要；勾選加入匯出清單；雙擊開詳細頁</div>
            </div>
            <span className="chip">Total <b>{(result?.total || 0).toLocaleString()}</b> 筆</span>
          </div>
          {items.length ? (
            <div className="res-tools">
              <label>
                <input
                  type="checkbox"
                  checked={allOnPage}
                  onChange={(e) => (e.target.checked ? basket.addMany(items) : basket.removeMany(items.map((x) => x.key)))}
                /> 全選本頁 {items.length} 筆
              </label>
              {pages > 1 ? (
                <label className="all-pages">
                  <input type="checkbox" checked={allPages} disabled={picking} onChange={(e) => toggleAllPages(e.target.checked)} />
                  {picking ? ' 選取中…' : <> 全選全部 <b>{(result?.total || 0).toLocaleString()}</b> 筆（所有頁）</>}
                </label>
              ) : null}
              <span className="hint">已勾選的會留在「匯出清單」，換別的關鍵字再查也還在。</span>
            </div>
          ) : null}
          <div className="res">
            {loading ? <div className="empty">查詢中…</div> : null}
            {!loading && error ? <div className="empty">查詢失敗：{error}</div> : null}
            {!loading && !error && result?.needInput ? <div className="empty">輸入關鍵字，或從左邊的 ATC 分類點選</div> : null}
            {!loading && !error && result && !result.needInput && !items.length ? <div className="empty">查無符合的藥品{p.onlyActive ? '（目前只看許可證有效，可以取消勾選再查）' : ''}</div> : null}
            {!loading && items.map((d) => (
              <div
                key={d.key}
                className={`item ${selected?.key === d.key ? 'sel' : ''}`}
                onClick={() => update({ sel: d.key }, true)}
                onDoubleClick={() => navigate(`/medication/${encodeURIComponent(d.key)}`)}
              >
                <input
                  type="checkbox"
                  className="pick"
                  checked={inBasket.has(d.key)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={() => basket.toggle(d)}
                  title="加入匯出清單"
                />
                <div className="body">
                  <div className="nm">{d.name_zh || d.name_en}</div>
                  <div className="en">{d.name_en}</div>
                </div>
                <span className="code-fav"><FavStar favs={favs} d={d} say={say} /><span className="code">{d.nhi_code || '自費'}</span></span>
                <div className="meta">
                  {d.atc ? <span className="tag t-gray">{d.atc}</span> : <span className="tag t-gray">無 ATC</span>}
                  {d.dosage_form ? <span className="tag t-gray">{d.dosage_form}</span> : null}
                  {d.ingredient ? <span className="tag t-gray ing">{d.ingredient}</span> : null}
                  <StatusTags d={d} />
                </div>
              </div>
            ))}
          </div>
          {pages > 1 ? (
            <div className="pager">
              <button type="button" className="btn sm sec" disabled={p.page <= 1} onClick={() => update({ page: p.page - 1 }, true)}>‹ 上一頁</button>
              <span>第 {p.page} / {pages} 頁</span>
              <button type="button" className="btn sm sec" disabled={p.page >= pages} onClick={() => update({ page: p.page + 1 }, true)}>下一頁 ›</button>
            </div>
          ) : null}
        </div>

        <div className="card quick">
          <QuickView item={selected} meta={meta} basket={basket} favs={favs} say={say} />
        </div>
      </div>
    </>
  );
}
