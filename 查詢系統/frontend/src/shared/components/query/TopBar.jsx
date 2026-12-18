export default function TopBar({
  account,
  role,
  activeModule,
  activeTab,
  favoriteCount,
  showFavoritesOnly,
  showUserDropdown,
  userMenuRef,
  dataAsOf,
  onToggleDropdown,
  onNavigate,
  onLogout,
}) {
  return (
    <header className="topbar topbar-v2 panel-shell">
      <div className="logo-box logo-box-v2">
        <div className="logo-box-title">整合式醫療代碼查詢</div>
        <div className="logo-box-subtitle">Clinical Terminology Explorer</div>
        {dataAsOf ? <div className="logo-box-asof">資料更新至 {dataAsOf}</div> : null}
      </div>

      <nav className="topnav topnav-v2">
        <button type="button" className="topnav-btn" onClick={() => onNavigate('HOME')}>
          HOME
        </button>

        <button
          type="button"
          className={`topnav-btn ${activeModule === 'ICD' ? 'active' : ''}`}
          onClick={() => onNavigate('ICD')}
        >
          ICD
        </button>

        <button
          type="button"
          className={`topnav-btn ${activeModule === 'LOINC' ? 'active' : ''}`}
          onClick={() => onNavigate('LOINC')}
        >
          LOINC
        </button>

        <button
          type="button"
          className={`topnav-btn ${activeModule === 'MEDICATION' ? 'active' : ''}`}
          onClick={() => onNavigate('MEDICATION')}
        >
          藥物
        </button>

        <button type="button" className="topnav-btn" disabled>
          SNOMED CT
        </button>
      </nav>

      <div className="user-menu user-menu-v2" ref={userMenuRef}>
        <div className="user-status-pill">
          <span className="user-status-main">{account || '使用者'}</span>
          <span className="user-status-sub">{role || 'user'} · {activeTab}</span>
        </div>

        <button
          type="button"
          className={`user-icon user-trigger ${showUserDropdown ? 'active' : ''}`}
          title="帳號選單"
          aria-haspopup="menu"
          aria-expanded={showUserDropdown}
          onClick={onToggleDropdown}
        >
          👤
        </button>

        {showUserDropdown && (
          <div className="user-dropdown panel-shell" role="menu">
            <div className="user-dropdown-header">
              <div className="user-dropdown-avatar">👤</div>
              <div>
                <div className="user-dropdown-name">{account || '使用者'}</div>
                <div className="user-dropdown-role">角色：{role}</div>
              </div>
            </div>

            <div className="user-dropdown-section">
              <div className="user-dropdown-label">資料來源</div>
              <div className="user-dropdown-value">目前模組：{activeModule}</div>
              <div className="user-dropdown-value">目前詞庫：{activeTab}</div>
            </div>

            <div className="user-dropdown-section">
              <div className="user-dropdown-label">使用狀態</div>
              <div className="user-dropdown-value">收藏數量：{favoriteCount}</div>
              <div className="user-dropdown-value">
                顯示模式：{showFavoritesOnly ? '收藏模式' : '一般查詢'}
              </div>
            </div>

            <button
              type="button"
              className="user-dropdown-action danger"
              onClick={() => {
                const ok = window.confirm('確定要登出嗎？');
                if (ok && onLogout) onLogout();
              }}
            >
              登出
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
