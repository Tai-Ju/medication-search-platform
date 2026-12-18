import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { medApi, downloadExport } from './api';
import { useBasket } from './useBasket';
import SearchView from './SearchView';
import DetailView from './DetailView';
import OrderDemoView from './OrderDemoView';
import CaseFileView from './CaseFileView';
import Tour from './Tour';
import { useTour } from './useTour';
import { useFavorites } from './useFavorites';
import FavoritesView from './FavoritesView';
import TcmView from './TcmView';
import { ORDER_DEMO, CASE_FILE, FAVORITES, TCM } from './labels';
import './medicationPlatform.css';

export default function MedicationPlatform({ account, role, onLogout }) {
  const { code } = useParams();
  const navigate = useNavigate();
  const [meta, setMeta] = useState(null);
  const [metaError, setMetaError] = useState('');
  const [toast, setToast] = useState('');
  const [showBasket, setShowBasket] = useState(false);
  const basket = useBasket();
  const tour = useTour();
  const favs = useFavorites();
  const toastTimer = useRef(null);

  useEffect(() => {
    medApi.meta().then(setMeta).catch((e) => setMetaError(e.message));
  }, []);

  const say = (msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2200);
  };

  const exportBasket = async () => {
    if (!basket.items.length) return say('匯出清單是空的，先在結果勾選藥品');
    try {
      const n = await downloadExport({ codes: basket.items.map((x) => x.key) });
      say(`已匯出 ${n} 筆`);
    } catch (e) {
      say(`匯出失敗：${e.message}`);
    }
  };

  const view = !code ? 'search' : code === ORDER_DEMO ? 'order' : code === CASE_FILE ? 'case' : code === FAVORITES ? 'favs' : code === TCM ? 'tcm' : 'detail';
  const shared = { meta, basket, favs, say };

  return (
    <div className="mp">
      <div className="mp-wrap">
        <div className="top">
          <div className="brand" onClick={() => navigate('/medication')} role="button" tabIndex={0}>
            <b>整合式醫療代碼查詢</b>
            <span>CLINICAL TERMINOLOGY EXPLORER</span>
          </div>
          <div className="nav">
            <Link to="/">HOME</Link>
            <Link to="/icd10">ICD</Link>
            <Link to="/loinc">LOINC</Link>
            <Link to="/medication" className="on">藥物</Link>
            <span className="off" title="SNOMED CT 需先以組織名義登記 Affiliate 授權">SNOMED CT</span>
          </div>
          <div className="user">
            {meta?.asOf ? <span className="chip">資料更新至 <b>{meta.asOf}</b></span> : null}
            <span className="chip"><b>{account || '使用者'}</b> · {role || 'user'}</span>
            <button
              type="button"
              className="btn sm sec"
              onClick={() => { if (window.confirm('確定要登出嗎？')) onLogout?.(); }}
            >
              登出
            </button>
          </div>
        </div>

        <div className="subnav">
          <Link to="/medication" className={view === 'search' ? 'on' : ''}>① 用藥查詢</Link>
          <span className={view === 'detail' ? 'on' : 'muted'}>② 藥品詳細頁</span>
          <Link to={`/medication/${ORDER_DEMO}`} className={view === 'order' ? 'on' : ''}>③ 開單畫面串接示意</Link>
          <Link to={`/medication/${CASE_FILE}`} className={view === 'case' ? 'on' : ''}>④ 案件藥品清單（IFR）</Link>
          <Link to={`/medication/${TCM}`} className={view === 'tcm' ? 'on' : ''}>⑤ 中藥</Link>
          <Link to={`/medication/${FAVORITES}`} className={`fav-link ${view === 'favs' ? 'on' : ''}`}>★ 我的收藏 {favs.items.length}</Link>
          <span className="sp" />
          <button type="button" className="tour-btn" onClick={tour.start}>▶ 使用教學</button>
          <button type="button" className={`basket-btn ${basket.items.length ? 'has' : ''}`} onClick={() => setShowBasket((v) => !v)}>
            匯出清單 <b>{basket.items.length}</b> 筆
          </button>
          <button type="button" className="btn sm pri" onClick={exportBasket} disabled={!basket.items.length}>
            ⬇ 匯出勾選（Excel）
          </button>
        </div>

        {showBasket ? (
          <div className="card basket">
            <div className="basket-head">
              <h3>匯出清單</h3>
              <span className="hint">可以分好幾次查詢、勾選，最後合在同一個 Excel。清單存在這台瀏覽器。</span>
              <span className="sp" />
              <button type="button" className="btn sm sec" onClick={() => { if (window.confirm('清空匯出清單？')) basket.clear(); }} disabled={!basket.items.length}>清空</button>
              <button type="button" className="btn sm sec" onClick={() => setShowBasket(false)}>收起</button>
            </div>
            {basket.items.length ? (
              <div className="basket-list">
                {basket.items.map((x) => (
                  <div key={x.key} className="basket-item">
                    <Link to={`/medication/${encodeURIComponent(x.key)}`}>{x.name_zh || x.name_en || x.key}</Link>
                    <span className="code">{x.key}</span>
                    <button type="button" className="x" title="移除" onClick={() => basket.toggle(x)}>✕</button>
                  </div>
                ))}
              </div>
            ) : <div className="empty">還沒有勾選藥品</div>}
          </div>
        ) : null}

        {metaError ? <div className="todo" style={{ marginTop: 12 }}>連不到藥品 API：{metaError}</div> : null}

        {view === 'search' && <SearchView {...shared} />}
        {view === 'detail' && <DetailView key={code} code={code} {...shared} />}
        {view === 'order' && <OrderDemoView {...shared} />}
        {view === 'case' && <CaseFileView {...shared} />}
        {view === 'favs' && <FavoritesView {...shared} />}
        {view === 'tcm' && <TcmView {...shared} />}
      </div>
      <div className={`toast ${toast ? 'on' : ''}`}>{toast}</div>
      <Tour tour={tour} />
    </div>
  );
}
