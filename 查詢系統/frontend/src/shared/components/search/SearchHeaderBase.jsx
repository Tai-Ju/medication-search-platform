export default function SearchHeaderBase({
  keyword,
  setKeyword,
  placeholder,
  onSearch,
  onClear,
  children,
}) {
  const handleInputFocus = () => {
    if (keyword) setKeyword('');
  };

  const handleInputChange = (event) => {
    setKeyword(event.target.value);
  };

  const handleInputKeyDown = (event) => {
    if (event.key === 'Enter') onSearch?.();
  };

  return (
    <div className="search-header-wrap panel-shell">
      <div className="search-header">
        <div className="search-box">
          <span className="search-icon">🔎</span>
          <input
            type="text"
            placeholder={placeholder}
            value={keyword}
            onFocus={handleInputFocus}
            onChange={handleInputChange}
            onKeyDown={handleInputKeyDown}
          />
        </div>

        {children}

        <button className="search-action-btn primary" type="button" onClick={onSearch}>
          搜尋
        </button>

        <button className="search-action-btn subtle" type="button" onClick={onClear}>
          清除
        </button>
      </div>
    </div>
  );
}
