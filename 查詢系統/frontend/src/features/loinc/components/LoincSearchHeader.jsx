import SearchHeaderBase from '../../../shared/components/search/SearchHeaderBase';
import { LOINC_HIERARCHY_OPTIONS } from '../constants/loincConstants';

export default function LoincSearchHeader({
  keyword,
  setKeyword,
  loincHierarchy = 'component_by_system',
  onLoincHierarchyChange,
  onSearch,
  onClear,
  placeholder = '輸入檢驗名稱、代碼或元件名稱',
}) {
  return (
    <SearchHeaderBase
      keyword={keyword}
      setKeyword={setKeyword}
      placeholder={placeholder}
      onSearch={onSearch}
      onClear={onClear}
    >
      <select
        className="search-select"
        value={loincHierarchy}
        onChange={(e) => onLoincHierarchyChange?.(e.target.value)}
        title="LOINC 分類樹模式"
      >
        {LOINC_HIERARCHY_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </SearchHeaderBase>
  );
}
