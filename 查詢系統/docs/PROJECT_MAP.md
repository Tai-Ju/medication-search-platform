# 程式碼分類地圖

## Backend API 對照

| 功能 | Route | Controller | Service | 主要用途 |
|---|---|---|---|---|
| 登入 / 註冊 | `routes/auth.js` | route 內處理 | `models/User.js` | 使用者登入、註冊、JWT |
| 搜尋 | `routes/search.routes.js` | `controllers/search.controller.js` | `services/search.service.js` | ICD / LOINC / Medication 搜尋 |
| Mapping | `routes/mapping.routes.js` | `controllers/mapping.controller.js` | `services/mapping.service.js` | ICD 版本轉換 |
| Tree | `routes/tree.routes.js` | `controllers/tree.controller.js` | `services/tree.service.js` | 樹狀分類與節點查詢 |
| Favorites | `routes/favorite.routes.js` | `controllers/favorite.controller.js` | `services/favorite.service.js` | 收藏功能 |

## Frontend 功能模組

| 功能 | 主要頁面 | API | Hook | 共用 UI |
|---|---|---|---|---|
| ICD | `pages/IcdPage.jsx` | `features/icd/api/` | `features/icd/hooks/` | `features/shared/components/TerminologyWorkbench.jsx` |
| LOINC | `pages/LoincPage.jsx` | `features/loinc/api/` | `features/loinc/hooks/` | `features/shared/components/TerminologyWorkbench.jsx` |
| Medication | `pages/MedicationPage.jsx` | `features/medication/api/` | `features/medication/hooks/` | `features/shared/components/TerminologyWorkbench.jsx` |
| Login | `pages/LoginPage.jsx` | `shared/api/authApi.js` | 頁面內狀態 | `styles/layout.css` |

## 修改位置速查

| 要改什麼 | 優先看哪裡 |
|---|---|
| MongoDB 連線 | `backend/src/config/db.js` |
| Collection 名稱 | `backend/src/constants/collections.js` |
| 搜尋欄位 / 查詢邏輯 | `backend/src/services/search.service.js` |
| 收藏按鈕 / 收藏狀態 | `frontend/src/features/shared/hooks/useFavorites.js`、`backend/src/services/favorite.service.js` |
| 樹狀分類顯示 | `frontend/src/shared/components/TreeSidebar.jsx`、`backend/src/services/tree.service.js` |
| 頁面樣式 | `frontend/src/styles/pages/QueryPage.css`、`frontend/src/styles/layout.css` |
| API Base URL | `frontend/.env.development` 或 `frontend/.env.example` |
