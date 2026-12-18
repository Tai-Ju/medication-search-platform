import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

// 第一次使用者的教學。每一步：先換到那一頁，再框出要看的地方，下方說明。
const STEPS = [
  {
    path: '/medication', target: '.top',
    title: '歡迎使用用藥查詢平台',
    desc: '這裡可以查台灣所有藥品（約 8.8 萬筆，含自費、已註銷），看每個藥的許可證、健保、ATC 與國際代碼，也能收藏常用的藥、匯出學術部要的藥品清單。接下來約 1 分鐘帶你看一遍。',
  },
  {
    path: '/medication?q=dapagliflozin', target: '.search',
    title: '① 一個搜尋框查五種欄位',
    desc: '品名、成分、ATC、健保代碼、許可證字號都可以直接打，不分大小寫，中英文都行。右邊下拉可以限定欄位。這裡用成分 <b>dapagliflozin</b> 示範。條件比較複雜時，按右邊的<b>「進階查詢」</b>（下一步介紹）。',
  },
  {
    path: '/medication?q=(C09A%5BATC%5D%20OR%20C09C%5BATC%5D)%20NOT%20C09AA01%5BATC%5D&adv=1', target: '.adv',
    title: '進階查詢：像 PubMed 一樣組條件',
    desc: '選欄位、輸入條件，按 <b>AND／OR／NOT</b> 加進查詢框；查詢框也可以直接改。逗號分開＝任一符合（<code>C09A,J01[ATC]</code>）。不知道怎麼寫就點<b>「試試看」</b>的範例。查過的條件留在下方<b>查詢歷史</b>，可以再用 AND／OR／NOT 組合。這裡示範：ACEI 和 ARB，排除 captopril。',
  },
  {
    path: '/medication?q=dapagliflozin', target: '.res .item',
    title: '每筆藥都看得到狀態',
    desc: '綠色「許可證有效」、藍色「健保給付中」、「已對到臨床藥品 SCD」等標籤一眼看出。點一下看右邊摘要，<b>雙擊</b>開完整詳細頁。右邊的 <b>☆</b> 是收藏。',
  },
  {
    path: '/medication?q=dapagliflozin', target: '.quick',
    title: '快速摘要與分享網址',
    desc: '右邊是選到那筆的摘要。「複製」會給公司內網打得開的網址，貼給別人或開單系統就能直接看這個藥。藥名旁的 <b>☆</b> 也可以收藏。',
  },
  {
    path: '/medication?atc=A10BD', target: '.cols > .card:first-child',
    title: '依 WHO ATC 分類往下找',
    desc: '不知道藥名時，從左邊分類點：A 消化道及代謝 → A10 糖尿病用藥 → A10B → A10BD 口服降血糖複方。右邊數字是筆數。',
  },
  {
    path: '/medication?atc=A10BD', target: '.filters',
    title: '篩選與學術部格式匯出',
    desc: '可以只看許可證有效、健保給付中，或依劑型、給藥途徑篩選。<b>「匯出目前條件全部（學術部格式）」</b>會產生和交付檔一樣的藥品清單 zip。',
  },
  {
    path: '/medication?atc=A10BD', target: '.res-tools',
    title: '勾選本頁，或全選所有頁',
    desc: '每筆左邊的方框可以勾選；「全選本頁」選這頁 50 筆，<b>「全選全部 N 筆（所有頁）」</b>一次選進所有頁的查詢結果。換關鍵字再查，勾過的還在，最後一起匯出 Excel。',
  },
  {
    path: '/medication?atc=A10BD', target: '.subnav .basket-btn',
    title: '匯出清單',
    desc: '勾選的藥品都在「匯出清單」，點它可以看、刪除；按旁邊「匯出勾選（Excel）」就下載。',
  },
  {
    path: '/medication?q=dapagliflozin', target: '.res .item .fav-star',
    title: '★ 收藏常用的藥',
    desc: '每筆藥右邊的 <b>☆</b> 按一下變 <b>★</b> 就收藏了。快速摘要的藥名旁、詳細頁右上也有同一顆。收藏跟著帳號存在伺服器，換電腦登入也在；再按一次就取消。',
  },
  {
    path: '/medication?q=dapagliflozin', target: '.subnav .fav-link',
    title: '★ 我的收藏（入口）',
    desc: '上方「★ 我的收藏」後面的數字是收藏筆數，點它看全部收藏。',
  },
  {
    path: '/medication/favorites', target: '.mp-wrap > .card',
    title: '★ 我的收藏（清單）',
    desc: '這裡列出所有收藏：點藥名開詳細頁，按 ★ 取消收藏，或「全部加入匯出清單」一次匯出 Excel。常用藥（例如某科固定開的藥）收在這裡，下次不用再查。',
  },
  {
    path: '/medication/BC25792100', target: '.urlbar',
    title: '② 藥品詳細頁：每個藥一個固定網址',
    desc: '網址是 <code>/medication/{健保代碼}</code>；沒有健保代碼的自費藥用許可證字號。開單系統點藥名就連到這裡。旁邊可以看 FHIR Medication JSON。',
  },
  {
    path: '/medication/BC25792100', target: '.detail-top .fav-star',
    title: '詳細頁也能收藏',
    desc: '詳細頁右上的「☆ 收藏」和列表上的是同一份收藏。',
  },
  {
    path: '/medication/BC25792100', target: '.dgrid',
    title: '詳細資料分區塊',
    desc: '基本資料、成分含量、ATC 五層、適應症與用法、RxNorm／DailyMed、相同 ATC 的其他藥品、台灣仿單與外觀照片。點 ATC 代碼可以回查詢頁看同類藥。',
  },
  {
    path: '/medication/order-demo', target: '.his',
    title: '③ 開單畫面串接示意',
    desc: '模擬院內用藥紀錄（病人為虛構）。點藥名會開平台詳細頁；同一張處方 ATC 相同時跳出「同類重複」提示（只是示意，不是臨床判斷）。',
  },
  {
    path: '/medication/case-file', target: '.cf-steps',
    title: '④ 案件藥品清單（IFR）：四個步驟',
    desc: '學術部自己就能把 IFR 轉成統計部用的藥品清單。流程固定四步：放檔案 → 系統讀出 ATC → <b>你確認</b> → 產生清單。撈藥之前一定先給你看。',
  },
  {
    path: '/medication/case-file', target: '.cf-how',
    title: '三種放法，選一種就好',
    desc: '<b>有 IFR</b>：Word 檔直接放。<b>自己整理</b>：下載「匯入範例（Excel）」，填英文名稱、ATC code。<b>只有幾個代碼</b>：用「貼上文字」，一行一類，例如 <code>ACEI: C09A</code>。',
  },
  {
    path: '/medication/case-file', target: '.drop',
    title: '放檔案',
    desc: '把檔案拖進虛線框，或點一下選檔。Word、Excel、CSV、TXT、文字型 PDF 都收；IFR 會先「接受全部修訂」再讀。案件編號空白時，系統從檔名或 IFR 內文抓。',
  },
  {
    path: '/medication/case-file', target: '.cf-zip',
    title: '右邊：規則與寫法對照',
    desc: '右邊是參考說明：產生的 zip 有哪三個檔、撈取規則，以及這個<b>「你寫的 → 系統讀成」</b>對照表（上層碼、範圍、排除、星號、小寫 x、舊版碼）。接下來用一份範例清單示範確認畫面。',
  },
  {
    path: '/medication/case-file', target: '.cf-read-btn',
    title: '② 系統讀出 ATC',
    desc: '放好檔案後按<b>「讀取 ATC，下一步確認」</b>，系統讀檔、找出 ATC、解讀寫法，幾秒後進到確認畫面。這一步還不會撈藥。',
  },
  {
    path: '/medication/case-file?sample=1', target: '.cm-stats', wait: 200,
    title: '③ 你確認：先看總數',
    desc: '這是範例清單讀出的結果。上方是總數：<b>採用</b>（綠色）可以直接撈，<b>需確認</b>（黃色）等你決定，<b>未採用</b>（灰色）是看不懂的寫法。每一列是一個類別，左邊是 IFR 原文，右邊是系統解讀。',
  },
  {
    path: '/medication/case-file?sample=1', target: '.atc-chip.st-warn',
    title: '黃色：需要你決定',
    desc: '例如 <code>NO3AX09</code> 第二個字是英文字母 O，系統猜是 <b>N03AX09</b>，但不會自動替換。<b>點一下代碼變綠色＝採用</b>，再點一次取消。小寫 <code>n03ag01</code> 也一樣先標黃色。',
  },
  {
    path: '/medication/case-file?sample=1', target: '.atc-chip.ex',
    title: '紅色虛線：排除',
    desc: '<code>ARB: C09C 排除 C09CA01</code> 讀成：撈 C09C 底下全部，再扣掉 losartan（C09CA01）。排除碼一樣可以點一下取消。代碼後面的小數字是撈到的健保藥品數。',
  },
  {
    path: '/medication/case-file?sample=1', target: '.cm-table tbody tr:first-child td:last-child',
    title: '最右欄：實際會撈的代碼',
    desc: '「撈取」欄是你確認後真正送去撈藥的寫法，點代碼時會跟著變。整列不要就取消最左邊的勾選，這一列會顯示「不撈」。',
  },
  {
    path: '/medication/case-file?sample=1', target: '.cm-edit-btn',
    title: '要修改不用回原始檔',
    desc: '某一列寫錯了，按該列的<b>「✎ 修改」</b>，直接改類別、英文名稱、ATC code 或健保代碼，按「儲存並重新解讀」就會重讀這一列。漏掉的類別按表格下方<b>「＋ 新增一列」</b>。只改這次的清單，原始 IFR 不會被動到。',
  },
  {
    path: '/medication/case-file?sample=1', target: '.cm-confirm > .row-actions',
    title: '確認，產生藥品清單',
    desc: '都看過後按「確認，產生藥品清單（zip）」，約 20 秒到 2 分鐘。要換檔案按「‹ 換檔案」。',
  },
  {
    path: '/medication', target: '.tour-btn',
    title: '教學結束',
    desc: '之後隨時按上方「▶ 使用教學」可以再看一次。開始使用吧！',
  },
];

export default function Tour({ tour }) {
  const { step, setStep, welcome, start, skip, stop } = tour;
  const navigate = useNavigate();
  const location = useLocation();
  const [rect, setRect] = useState(null);
  const [auto, setAuto] = useState(false);
  const elRef = useRef(null);

  const current = step === null ? null : STEPS[step];

  // 換頁
  useEffect(() => {
    if (!current) return;
    const here = location.pathname + location.search;
    if (here !== current.path) navigate(current.path);
  }, [current, location.pathname, location.search, navigate]);

  // 等目標出現，捲到畫面中，記下位置
  useEffect(() => {
    if (!current) return undefined;
    let alive = true;
    let tries = 0;
    elRef.current = null;
    const find = () => {
      if (!alive) return;
      const el = document.querySelector(current.target);
      if (el) {
        elRef.current = el;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => { if (alive) setRect(el.getBoundingClientRect()); }, 450);
      } else if (tries < (current.wait || 40)) {
        tries += 1;
        setTimeout(find, 150);
      } else {
        setRect(null);
      }
    };
    const t = setTimeout(find, 200);
    return () => { alive = false; clearTimeout(t); };
  }, [current, location.pathname, location.search]);

  // 捲動、縮放時跟著移動
  useEffect(() => {
    if (!current) return undefined;
    const update = () => { if (elRef.current) setRect(elRef.current.getBoundingClientRect()); };
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => { window.removeEventListener('scroll', update, true); window.removeEventListener('resize', update); };
  }, [current]);

  const next = useCallback(() => {
    setRect(null);
    if (step >= STEPS.length - 1) { stop(); setAuto(false); } else setStep(step + 1);
  }, [step, setStep, stop]);
  const prev = () => { if (step > 0) { setRect(null); setStep(step - 1); } };

  // 自動播放
  useEffect(() => {
    if (!auto || step === null) return undefined;
    const t = setTimeout(next, 6500);
    return () => clearTimeout(t);
  }, [auto, step, next]);

  // 鍵盤：→ 下一步、← 上一步、Esc 結束
  useEffect(() => {
    if (step === null) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') { stop(); setAuto(false); }
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (welcome && step === null) {
    return (
      <div className="tour-mask">
        <div className="tour-welcome">
          <div className="kick">FIRST TIME?</div>
          <h3>第一次使用嗎？</h3>
          <p>花 1 分鐘看一下：怎麼查藥、看詳細資料、勾選匯出、產生學術部藥品清單。</p>
          <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn sec" onClick={skip}>先不用</button>
            <button type="button" className="btn pri" onClick={start}>▶ 開始教學</button>
          </div>
          <p className="hint" style={{ marginTop: 8 }}>之後隨時按上方「▶ 使用教學」可以再看。</p>
        </div>
      </div>
    );
  }
  if (!current) return null;

  const pad = 6;
  return (
    <>
      <div className="tour-block" />
      {rect ? (
        <div
          className="tour-ring"
          style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }}
        />
      ) : null}
      <div className="tour-cap">
        <div className="t">{current.title}</div>
        <div className="d" dangerouslySetInnerHTML={{ __html: current.desc }} />
        <div className="row">
          <div className="dots">{STEPS.map((s, i) => <i key={s.title} className={i <= step ? 'on' : ''} />)}</div>
          <span className="cnt">{step + 1} / {STEPS.length}</span>
          <button type="button" onClick={() => setAuto((v) => !v)}>{auto ? '⏸ 停止自動' : '▶ 自動播放'}</button>
          <button type="button" onClick={prev} disabled={step === 0}>‹ 上一步</button>
          <button type="button" className="pri" onClick={next}>{step === STEPS.length - 1 ? '完成' : '下一步 ›'}</button>
          <button type="button" onClick={() => { stop(); setAuto(false); }}>✕ 結束（Esc）</button>
        </div>
      </div>
    </>
  );
}
