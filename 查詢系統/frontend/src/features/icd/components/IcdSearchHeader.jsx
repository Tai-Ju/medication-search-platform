import SearchHeaderBase from '../../../shared/components/search/SearchHeaderBase';

const DEFAULT_ICD_FIELD_OPTIONS = [
  { value: 'all', label: 'All Field' },
  { value: 'code', label: 'Code' },
  { value: 'en', label: 'English' },
  { value: 'zh', label: '繁中' },
  { value: 'cn', label: '簡中' },
];

export default function IcdSearchHeader({
  keyword,
  setKeyword,
  field,
  setField,
  onSearch,
  onClear,
  placeholder = '輸入疾病、代碼或診斷名稱',
  fieldOptions,
}) {
  const options = Array.isArray(fieldOptions) && fieldOptions.length > 0
    ? fieldOptions
    : DEFAULT_ICD_FIELD_OPTIONS;

  return (
    <SearchHeaderBase
      keyword={keyword}
      setKeyword={setKeyword}
      placeholder={placeholder}
      onSearch={onSearch}
      onClear={onClear}
    >
      <select
        className="field-select"
        value={field}
        onChange={(e) => setField(e.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </SearchHeaderBase>
  );
}
