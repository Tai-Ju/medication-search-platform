import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { medApi } from './api';
import StatusTags from './StatusTags';
import FavStar from './FavStar';
import { RX, copyText, detailUrl } from './labels';

function Img({ src, alt }) {
  const [bad, setBad] = useState(false);
  if (bad) return <span className="hint">（照片無法載入，可點連結到食藥署看）</span>;
  return (
    <a href={src} target="_blank" rel="noreferrer">
      <img src={src} alt={alt} onError={() => setBad(true)} />
    </a>
  );
}

function PeerList({ items, empty }) {
  if (!items.length) return <span className="hint">{empty}</span>;
  return (
    <div className="same">
      {items.map((x) => (
        <Link key={x.key} to={`/medication/${encodeURIComponent(x.key)}`}>
          <b>{x.name_zh || x.name_en}</b> <span className="code">{x.nhi_code || '自費'}</span>
          <br />
          <span className="sub">
            {x.ingredient || x.atc_name} · {x.dosage_form}
            {x.nhi_price ? ` · ${x.nhi_price} 元` : ''}
            {x.license_status !== 'active' ? ' · 許可證非有效' : ''}
          </span>
        </Link>
      ))}
    </div>
  );
}

export default function DetailView({ code, meta, basket, favs, say }) {
  const navigate = useNavigate();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [fhir, setFhir] = useState(null);
  const [fhirError, setFhirError] = useState('');

  useEffect(() => {
    medApi.item(code).then(setD).catch((e) => setError(e.message));
    window.scrollTo(0, 0);
  }, [code]);

  if (error) {
    return (
      <div className="card" style={{ marginTop: 12 }}>
        <h3>找不到這個藥品</h3>
        <p className="hint">網址代碼：{code}。可以是健保代碼（例：BC26476100），沒有健保代碼的自費藥用許可證字號。</p>
        <p className="hint">{error}</p>
        <button type="button" className="btn pri" onClick={() => navigate('/medication')}>回到查詢</button>
      </div>
    );
  }
  if (!d) return <div className="card" style={{ marginTop: 12 }}><div className="empty">載入中…</div></div>;

  const url = detailUrl(meta, d.key);
  const toggleFhir = async () => {
    if (fhir || fhirError) { setFhir(null); setFhirError(''); return; }
    try { setFhir(await medApi.fhir(d.key)); } catch (e) { setFhirError(e.message); }
  };
  const b = d.basic;
  const tw = d.tw_label;

  return (
    <>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="detail-top">
          <button type="button" className="btn sm sec" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/medication'))}>← 回到查詢</button>
          <span className="kick">MEDICATION DETAIL · /medication/{d.key}</span>
          <span className="sp" />
          <FavStar favs={favs} d={d} say={say} big />
          <button type="button" className="btn sm sec" onClick={() => basket.toggle(d)}>
            {basket.has(d.key) ? '✓ 已在匯出清單' : '＋ 加入匯出清單'}
          </button>
        </div>
        <h2>{d.name_zh || d.name_en}</h2>
        <div className="en">{d.name_en}</div>
        <div className="tags">
          <StatusTags d={d} />
          {b.drug_class ? <span className="tag t-gray">{b.drug_class}</span> : null}
          {b.nhi_category ? <span className="tag t-gray">{b.nhi_category}</span> : null}
          {b.controlled_level ? <span className="tag t-warn">管制 {b.controlled_level}</span> : null}
        </div>
        <div className="urlbar">
          <span title={url}>🔗 {url}</span>
          <button type="button" className="btn sm pri" onClick={async () => say((await copyText(url)) ? '已複製連結' : url)}>複製連結</button>
          <button type="button" className="btn sm sec" onClick={toggleFhir}>FHIR Medication JSON</button>
        </div>
        <div className="hint">網址代碼用{d.urlKey}{d.nhi_code ? '' : '（這筆沒有健保代碼，是自費或非健保品項）'}。開單系統只要組出 /medication/&#123;健保代碼&#125;，自費藥用 /medication/&#123;許可證字號&#125;。</div>
        {fhir ? <><pre>{JSON.stringify(fhir, null, 2)}</pre><div className="hint">對應 GET /api/fhir/Medication/{d.key}（需登入）</div></> : null}
        {fhirError ? <div className="todo">FHIR 讀取失敗：{fhirError}</div> : null}
      </div>

      <div className="dgrid">
        <div className="card sec">
          <h4>基本資料</h4>
          <dl className="kv">
            <dt>健保代碼</dt><dd>{d.nhi_code ? <span className="code">{d.nhi_code}</span> : '—（非健保品項）'}</dd>
            <dt>許可證字號</dt><dd>{d.license_no || '—'}{b.license_valid_until ? `（有效至 ${b.license_valid_until}）` : ''}</dd>
            {b.cancel_status || b.cancel_date ? <><dt>註銷</dt><dd>{[b.cancel_status, b.cancel_date, b.cancel_reason].filter(Boolean).join('　')}</dd></> : null}
            <dt>許可證種類</dt><dd>{b.license_type || '—'}</dd>
            <dt>劑型</dt><dd>{d.dosage_form || '—'}（{d.route}）</dd>
            <dt>包裝</dt><dd>{b.package || '—'}</dd>
            <dt>健保價</dt><dd>{d.nhi_price ? `${d.nhi_price} 元` : '—'}</dd>
            <dt>健保給付期間</dt><dd>{b.nhi_last_paid_start ? `${b.nhi_last_paid_start} 起${b.nhi_last_paid_end ? `，至 ${b.nhi_last_paid_end}` : ''}` : '—'}{b.nhi_first_start ? `（首次 ${b.nhi_first_start}）` : ''}</dd>
            <dt>藥商</dt><dd>{b.applicant || '—'}</dd>
            <dt>製造廠</dt><dd>{b.manufacturers || '—'}</dd>
          </dl>
        </div>

        <div className="card sec">
          <h4>成分與含量</h4>
          <p><b>{d.ingredient_detail.nhi_ingredient || d.ingredient || '—'}</b></p>
          {d.ingredient_detail.main_ingredient ? <p className="hint">主成分（食藥署）：{d.ingredient_detail.main_ingredient}</p> : null}
          <h4 style={{ marginTop: 14 }}>ATC 分類（WHO）</h4>
          {d.atc_path.length ? (
            <div className="atc">
              {d.atc_path.map((x, i) => (
                <div key={x.code} style={{ marginLeft: i * 14 }}>
                  <Link className="code" to={`/medication?atc=${x.code.slice(0, 5)}`}>{x.code}</Link>
                  <span>{x.name}</span>
                </div>
              ))}
            </div>
          ) : <p className="hint">這筆沒有 ATC 代碼</p>}
          {d.who?.ddd ? <p className="hint" style={{ marginTop: 6 }}>WHO DDD：{d.who.ddd}</p> : null}
          {d.atc_secondary ? <p className="hint">次要 ATC：{d.atc_secondary}</p> : null}
        </div>

        <div className="card sec">
          <h4>適應症</h4>
          <p className="pre">{d.indication || '（字典無資料，請見仿單）'}</p>
          <h4 style={{ marginTop: 14 }}>用法用量</h4>
          <p className="pre">{d.dosage_usage || '（字典無資料，請見仿單）'}</p>
        </div>

        <div className="card sec">
          <h4>國際代碼</h4>
          <dl className="kv">
            <dt>成分 RxCUI</dt>
            <dd>{d.rxnorm.ingredients.length ? d.rxnorm.ingredients.map((x) => <div key={x.name}>{x.name} <span className="code">{x.rxcui || '—'}</span></div>) : '尚未對到'}</dd>
            <dt>臨床藥品 SCD</dt>
            <dd>{d.rxnorm.scd_rxcui ? <><span className="code">{d.rxnorm.scd_rxcui}</span> {d.rxnorm.scd_name}</> : <span className={`tag ${(RX[d.rxnorm.status] || RX[''])[1]}`}>{(RX[d.rxnorm.status] || RX[''])[0]}</span>}</dd>
            <dt>美國仿單</dt>
            <dd>{d.rxnorm.scd_name ? <a href={`https://dailymed.nlm.nih.gov/dailymed/search.cfm?query=${encodeURIComponent(d.rxnorm.scd_name)}`} target="_blank" rel="noreferrer">DailyMed（參考用）↗</a> : '—'}</dd>
            <dt>SNOMED CT</dt><dd><span className="tag t-gray">待授權</span></dd>
          </dl>
          <p className="hint" style={{ marginTop: 8 }}>RxNorm 對照是名稱比對結果，臨床使用前請以仿單與藥師審核為準。</p>
        </div>

        <div className="card sec">
          <h4>相同 ATC 的其他藥品 <span className="hint">共 {d.same_atc.total} 筆{d.same_atc.total > 20 ? '，列前 20 筆' : ''}</span></h4>
          <PeerList items={d.same_atc.items} empty="沒有相同 ATC 的其他藥品" />
          {d.same_atc.total > 20 && d.atc ? <Link className="btn sm sec" style={{ marginTop: 8 }} to={`/medication?atc=${d.atc}`}>在查詢頁看全部 {d.same_atc.total} 筆 →</Link> : null}
          {d.same_license.length ? (
            <>
              <h4 style={{ marginTop: 14 }}>同一張許可證的其他健保代碼</h4>
              <PeerList items={d.same_license} empty="" />
            </>
          ) : null}
        </div>

        <div className="card sec">
          <h4>台灣仿單、外盒、外觀</h4>
          <dl className="kv">
            <dt>台灣仿單</dt><dd>{tw.leaflet_url ? <a href={tw.leaflet_url} target="_blank" rel="noreferrer">食藥署仿單 PDF ↗</a> : '—'}</dd>
            <dt>外盒</dt><dd>{tw.box_images.length ? tw.box_images.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer" style={{ marginRight: 8 }}>圖 {i + 1}</a>) : '—'}</dd>
            <dt>外觀</dt><dd>{tw.appearance || '—'}</dd>
          </dl>
          {tw.appearance_images.length ? <div className="pics">{tw.appearance_images.map((u) => <Img key={u} src={u} alt="藥品外觀照片" />)}</div> : null}
          <div className="hint" style={{ marginTop: 6 }}>來源：食藥署開放資料 39、42</div>

          <h4 style={{ marginTop: 14 }}>交互作用、禁忌、副作用 <span className="tag t-gray">之後</span></h4>
          <div className="todo">目前沒有資料來源。免費來源只能做得很淺，有學術佐證的知識庫要付費。12/11 討論的方向：之後和醫生合作，由醫生提供資料。</div>
        </div>
      </div>
    </>
  );
}
