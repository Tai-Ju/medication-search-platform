import { Fragment, useEffect, useState } from 'react';
import API_BASE, { apiRequest } from '../../shared/api/client';

const TW_CORE_SYSTEM = 'https://twcore.mohw.gov.tw/ig/twcore/CodeSystem/nhi-medication-ch-herb-tw';

function token() {
  try { return JSON.parse(localStorage.getItem('currentSession') || 'null')?.token || ''; } catch { return ''; }
}

function UploadBox({ kind, onDone, say }) {
  const [busy, setBusy] = useState(false);
  const pick = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/api/medication/tcm/upload?kind=${encodeURIComponent(kind)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', Authorization: `Bearer ${token()}` },
        body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || res.status);
      say(`${kind}已匯入，中藥共 ${data.count} 筆`);
      onDone();
    } catch (e) {
      say(`${kind}匯入失敗：${e.message}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <label className="btn sm sec" style={{ cursor: 'pointer' }}>
      <input type="file" accept=".xlsx" style={{ display: 'none' }} onChange={(e) => pick(e.target.files?.[0])} />
      {busy ? '匯入中…' : `上傳${kind} xlsx`}
    </label>
  );
}

export default function TcmView({ say }) {
  const [status, setStatus] = useState(null);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState('');
  const [kind, setKind] = useState('');
  const [onlyActive, setOnlyActive] = useState(true);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [sel, setSel] = useState(null);
  const [detail, setDetail] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => { apiRequest('/api/medication/tcm/status').then(setStatus).catch(() => setStatus({ count: 0 })); }, [tick]);

  useEffect(() => {
    if (!status?.count) return;
    const u = new URLSearchParams({ q, kind, page: String(page), pageSize: '50', active: onlyActive ? '1' : '' });
    apiRequest(`/api/medication/tcm/search?${u}`).then((r) => { setResult(r); if (!sel && r.items[0]) setSel(r.items[0].code); }).catch((e) => say(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, kind, page, onlyActive, status?.count]);

  useEffect(() => {
    if (!sel) return;
    apiRequest(`/api/medication/tcm/item/${encodeURIComponent(sel)}`).then(setDetail).catch(() => setDetail(null));
  }, [sel]);

  const reimport = async () => {
    try {
      const r = await apiRequest('/api/medication/tcm/refresh', { method: 'POST' });
      say(`已重新匯入，中藥共 ${r.count} 筆`);
      setTick((t) => t + 1);
    } catch (e) { say(e.message); }
  };

  const pages = result ? Math.ceil(result.total / result.pageSize) : 0;
  const info = status?.info || {};

  return (
    <>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="res-head">
          <div>
            <div className="kick">TRADITIONAL CHINESE MEDICINE</div>
            <h3>中藥（健保署中藥用藥品項表）</h3>
            <div className="step">
              單方 {status?.single ?? 0} 筆、複方 {status?.multi ?? 0} 筆（給付中 {status?.active ?? 0}）
              {status?.syncedAt ? `，匯入於 ${new Date(status.syncedAt).toLocaleString('zh-TW', { hour12: false })}` : ''}
              {info['單方']?.file ? `；檔案：${info['單方'].file.trim()}、${info['複方']?.file?.trim() || '缺複方'}` : ''}
            </div>
          </div>
          <span className="sp" />
          <div className="row-actions">
            <UploadBox kind="單方" onDone={() => setTick((t) => t + 1)} say={say} />
            <UploadBox kind="複方" onDone={() => setTick((t) => t + 1)} say={say} />
            <button type="button" className="btn sm sec" onClick={reimport}>從資料夾重新匯入</button>
          </div>
        </div>
        <p className="hint" style={{ marginTop: 8 }}>
          資料來源：<a href={status?.page || 'https://www.nhi.gov.tw/ch/cp-14300-03585-2467-1.html'} target="_blank" rel="noreferrer">健保署「中藥用藥品項表」↗</a>
          （單方、複方各一份 xlsx，健保署不定期更新）。下載後用上面按鈕上傳，或放進 <code>合併\中藥\</code>（檔名含「單方」「複方」與「115.12.01更新」這類日期）。每天 06:10 的排程會用 <code>update_tcm.py</code> 檢查健保署有沒有新版；平台每分鐘看一次資料夾，有新檔自動匯入。
          代碼對應 TW Core CodeSystem <code>nhi-medication-ch-herb-tw</code>。
        </p>
      </div>

      {!status?.count ? (
        <div className="card" style={{ marginTop: 12 }}>
          <div className="empty">還沒有中藥資料。請先到健保署頁面下載「單方」「複方」xlsx，再用上方按鈕上傳。</div>
        </div>
      ) : (
        <>
          <div className="search">
            <span className="ico">🌿</span>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { setQ(draft.trim()); setPage(1); setSel(null); } }}
              placeholder="輸入藥材、方名、健保代碼或藥廠（例：黃耆、加味逍遙散、A061308、順天堂）"
            />
            <select value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); setSel(null); }}>
              <option value="">單方＋複方</option>
              <option value="單方">單方（藥材）</option>
              <option value="複方">複方（方劑）</option>
            </select>
            <button type="button" className="btn pri" onClick={() => { setQ(draft.trim()); setPage(1); setSel(null); }}>搜尋</button>
          </div>
          <div className="filters">
            <label><input type="checkbox" checked={onlyActive} onChange={(e) => { setOnlyActive(e.target.checked); setPage(1); setSel(null); }} /> 只看健保給付中（排除已不再收載）</label>
            <span className="note">單方的「藥材名」由品名去掉廠牌與劑型推得，少數品名特殊的需人工確認。</span>
          </div>
          <div className="cols tcm-cols" style={{ marginTop: 12 }}>
            <div className="card">
              <div className="res-head">
                <div><div className="kick">RESULTS</div><h3>中藥品項</h3></div>
                <span className="chip">Total <b>{(result?.total || 0).toLocaleString()}</b> 筆</span>
              </div>
              <div className="res">
                {(result?.items || []).map((x) => (
                  <div key={x.code} className={`item ${sel === x.code ? 'sel' : ''}`} onClick={() => setSel(x.code)}>
                    <span />
                    <div className="body">
                      <div className="nm">{x.name_zh}</div>
                      <div className="en">{x.base_name}{x.manufacturer ? ` · ${x.manufacturer}` : ''}</div>
                    </div>
                    <span className="code">{x.code}</span>
                    <div className="meta">
                      <span className={`tag ${x.kind === '單方' ? 't-ok' : 't-blue'}`}>{x.kind}</span>
                      {x.dosage_form ? <span className="tag t-gray">{x.dosage_form}</span> : null}
                      {x.efficacy ? <span className="tag t-gray">{x.efficacy}</span> : null}
                      <span className={`tag ${x.status === 'active' ? 't-ok' : 't-no'}`}>{x.status === 'active' ? '健保給付中' : `不再收載 ${x.delisted}`}</span>
                    </div>
                  </div>
                ))}
                {result && !result.items.length ? <div className="empty">查無符合的中藥</div> : null}
              </div>
              {pages > 1 ? (
                <div className="pager">
                  <button type="button" className="btn sm sec" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ 上一頁</button>
                  <span>第 {page} / {pages} 頁</span>
                  <button type="button" className="btn sm sec" disabled={page >= pages} onClick={() => setPage(page + 1)}>下一頁 ›</button>
                </div>
              ) : null}
            </div>
            <div className="card quick">
              {!detail ? <div className="empty">選一筆看詳細資料</div> : (
                <>
                  <div className="kick">中藥 · {detail.kind}</div>
                  <h3>{detail.name_zh}</h3>
                  <dl className="kv">
                    <dt>健保代碼</dt><dd><span className="code">{detail.code}</span></dd>
                    <dt>{detail.kind === '單方' ? '藥材名' : '基準方名'}</dt><dd>{detail.base_name || '—'}</dd>
                    <dt>劑型</dt><dd>{detail.dosage_form || '—'}</dd>
                    {detail.efficacy ? <><dt>效能</dt><dd>{detail.efficacy}</dd></> : null}
                    <dt>廠牌</dt><dd>{detail.brand || '—'}</dd>
                    <dt>製造廠</dt><dd>{detail.manufacturer || '—'}</dd>
                    <dt>發證日期</dt><dd>{detail.license_date || '—'}</dd>
                    <dt>健保狀態</dt><dd><span className={`tag ${detail.status === 'active' ? 't-ok' : 't-no'}`}>{detail.status === 'active' ? '給付中' : '不再收載'}</span>{detail.delisted ? `，不再收載日 ${detail.delisted}` : ''}{detail.note ? `，${detail.note}` : ''}</dd>
                  </dl>
                  <h4 style={{ margin: '14px 0 6px', fontSize: 14 }}>健保署原始欄位</h4>
                  <dl className="kv">
                    {Object.entries(detail.raw || {}).filter(([, v]) => v).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}
                  </dl>
                  <h4 style={{ margin: '14px 0 6px', fontSize: 14 }}>FHIR coding</h4>
                  <pre>{JSON.stringify({ system: TW_CORE_SYSTEM, code: detail.code, display: detail.name_zh }, null, 2)}</pre>
                  {detail.same?.length ? (
                    <>
                      <h4 style={{ margin: '14px 0 6px', fontSize: 14 }}>同{detail.kind === '單方' ? '藥材' : '方名'}的其他廠牌（{detail.same.length}）</h4>
                      <div className="same">
                        {detail.same.map((x) => (
                          <a key={x.code} href="#tcm" onClick={(e) => { e.preventDefault(); setSel(x.code); }}>
                            <b>{x.name_zh}</b> <span className="code">{x.code}</span><br /><span className="sub">{x.manufacturer} · {x.dosage_form}</span>
                          </a>
                        ))}
                      </div>
                    </>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
