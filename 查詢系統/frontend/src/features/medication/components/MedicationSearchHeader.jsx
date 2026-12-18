import SearchHeaderBase from '../../../shared/components/search/SearchHeaderBase';

const NLM_NOTICE = 'This product uses publicly available data courtesy of the U.S. National Library of Medicine (NLM), National Institutes of Health, Department of Health and Human Services; NLM is not responsible for the product and does not endorse or recommend this or any other product.';

const MEDICATION_FIELD_OPTIONS = [
  { value: 'all', label: 'All Field' },
  { value: 'code', label: '藥物代碼' },
  { value: 'ingredient', label: '成分' },
  { value: 'nhi_code', label: 'NHI Code' },
  { value: 'atc_code', label: 'ATC 代碼' },
  { value: 'medication_name', label: '藥品名稱（中 / 英文）' },
  { value: 'vendor_manufacturer', label: '藥商或製造商' },
];

export default function MedicationSearchHeader({
  keyword,
  setKeyword,
  field,
  setField,
  onSearch,
  onClear,
  placeholder = '輸入藥品名稱、成分、ATC / NHI / TFDA 代碼',
}) {
  return (
    <>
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
          {MEDICATION_FIELD_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </SearchHeaderBase>
      <p className="rxnorm-notice">
        藥品的 RxNorm 代碼來自美國國家醫學圖書館公開資料。{NLM_NOTICE}
      </p>
    </>
  );
}
