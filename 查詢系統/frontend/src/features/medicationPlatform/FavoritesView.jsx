import { Link } from 'react-router-dom';

export default function FavoritesView({ favs, basket, say }) {
  const list = favs.items;
  const toBasket = () => {
    basket.addMany(list.map((x) => ({ key: x.code, name_zh: x.zh, name_en: x.en })));
    say(`已把 ${list.length} 筆收藏加入匯出清單`);
  };
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="res-head">
        <div>
          <div className="kick">MY FAVORITES</div>
          <h3>我的收藏</h3>
          <div className="step">收藏跟著帳號存在伺服器，換電腦登入也看得到。在結果列表、摘要或詳細頁按 ☆ 收藏。</div>
        </div>
        <span className="chip">共 <b>{list.length}</b> 筆</span>
      </div>
      {favs.error ? <div className="todo" style={{ marginTop: 10 }}>收藏讀取失敗：{favs.error}（可能要重新登入）</div> : null}
      {list.length ? (
        <>
          <div className="res-tools">
            <button type="button" className="btn sm sec" onClick={toBasket}>全部加入匯出清單</button>
            <span className="hint">要匯出 Excel 時，先加入匯出清單，再按上方「匯出勾選（Excel）」。</span>
          </div>
          <div className="res">
            {list.map((x) => (
              <div key={x.code} className="item fav-item">
                <button
                  type="button"
                  className="fav-star on"
                  title="取消收藏"
                  onClick={async () => { try { await favs.toggle({ key: x.code, name_zh: x.zh, name_en: x.en }); say('已取消收藏'); } catch (e) { say(`失敗：${e.message}`); } }}
                >★</button>
                <div className="body">
                  <Link className="nm" to={`/medication/${encodeURIComponent(x.code)}`}>{x.zh || x.en || x.code}</Link>
                  <div className="en">{x.en}</div>
                </div>
                <span className="code">{x.code}</span>
                <div className="meta">
                  <span className="tag t-gray">收藏於 {x.createdAt ? new Date(x.createdAt).toLocaleDateString('zh-TW') : '—'}</span>
                  <button type="button" className="btn sm sec" onClick={() => basket.toggle({ key: x.code, name_zh: x.zh, name_en: x.en })}>
                    {basket.has(x.code) ? '✓ 已在匯出清單' : '＋ 匯出清單'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : <div className="empty" style={{ marginTop: 10 }}>還沒有收藏。查到常用的藥時，按藥名旁的 ☆ 就會出現在這裡。</div>}
    </div>
  );
}
