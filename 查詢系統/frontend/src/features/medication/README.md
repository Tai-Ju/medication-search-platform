# Medication feature

藥物模組的前端程式集中放在這裡，避免和 ICD 搜尋 hook 混在一起。

- `api/medicationSearchApi.js`：只負責呼叫 `/api/search` 並固定 `type: MEDICATION`
- `hooks/useMedicationSearch.js`：只處理藥物查詢狀態、錯誤、清除、選取結果
- `components/`：未來藥物專用欄位或結果卡片可放這裡
- `handlers/`：未來藥物欄位轉換、代碼格式化、資料清洗邏輯可放這裡
