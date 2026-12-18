export default function FavStar({ favs, d, say, big = false }) {
  const on = favs.has(d.key);
  return (
    <button
      type="button"
      className={`fav-star ${on ? 'on' : ''} ${big ? 'big' : ''}`}
      title={on ? '取消收藏' : '加入收藏'}
      aria-pressed={on}
      onClick={async (e) => {
        e.stopPropagation();
        try {
          const now = await favs.toggle(d);
          say(now ? '已加入收藏' : '已取消收藏');
        } catch (err) {
          say(`收藏失敗：${err.message}`);
        }
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {on ? '★' : '☆'}{big ? (on ? ' 已收藏' : ' 收藏') : ''}
    </button>
  );
}
