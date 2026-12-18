# 前端

這個資料夾只有畫面。資料請求都走 `shared/api/client.js` 裡的後端位址，不讀 MongoDB。

# Frontend src 分類

- `app/`：React 入口與 Router。
- `pages/`：頁面層，負責組合功能，不放大量資料處理。
- `features/`：依功能分類，例如 ICD、LOINC、Medication。
- `features/shared/`：多個查詢模組共用的 workbench、hooks、config。
- `shared/`：全站共用 API client、元件、hooks、utils。
- `styles/`：全域、layout、component、page CSS。

維護原則：頁面負責組合，hook 負責狀態，api 負責後端呼叫，component 負責畫面。
