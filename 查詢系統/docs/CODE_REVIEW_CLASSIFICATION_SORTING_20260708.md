# search_systenV2 程式整理分析、分類與排序報告

產生日期：2026-07-08

## 1. 專案整體判斷

此專案已經從舊版零散結構整理成較清楚的四大區塊：

```text
search_systen/
├── frontend/        # React + Vite 前端
├── backend/         # Node.js + Express + MongoDB 後端
├── docs/            # 專案文件、維護說明、歷史整理紀錄
├── docker/          # Docker 前端設定、nginx 設定
├── docker-compose.yml
└── README.md
```

目前主架構是合理的，建議不要再大幅搬動。後續整理重點應放在：

1. 移除 ZIP 內的 node_modules，避免依賴包造成檔案爆量與跨平台錯誤。
2. 保留 frontend/src/features 作為前端主要功能分類。
3. 保留 backend/src/features 作為後端各醫療碼系統邏輯分類。
4. 把舊版歷史文件維持在 docs/archive，不要混在根目錄。
5. 新增功能時依「功能模組」放入 icd、loinc、medication 或 shared，不要再新增散落的 api、hooks、handlers 目錄。

## 2. 檔案數與體積分析

本次 ZIP 內含 node_modules，因此整體檔案數偏大。

| 項目 | 數量 / 狀態 |
|---|---:|
| ZIP 解壓後全部檔案 | 約 6425 個 |
| 排除 node_modules、.git 後實際開發檔案 | 約 151 個 |
| frontend 大小 | 約 87 MB |
| backend 大小 | 約 14 MB |
| docs 大小 | 約 65 KB |

結論：專案程式本身不算混亂，主要問題是把 `node_modules` 一起打包了。建議交作業、備份或傳給別人時只打包原始碼，不要包含 `node_modules`。

## 3. 前端分類結果

前端目前採用：

```text
frontend/src/
├── app/                 # App.jsx、main.jsx、路由入口
├── pages/               # ICD、LOINC、藥品、登入頁面
├── features/            # 各功能模組
│   ├── icd/             # ICD 查詢功能
│   ├── loinc/           # LOINC 查詢功能
│   ├── medication/      # 藥品查詢功能
│   └── shared/          # 醫療碼查詢共用工作台邏輯
├── shared/              # 全站共用 API、元件、hooks、utils
├── assets/              # 靜態資料 JSON
└── styles/              # CSS 樣式
```

### 前端功能排序

建議閱讀 / 維護順序如下：

1. `frontend/src/app/main.jsx`：React 入口。
2. `frontend/src/app/App.jsx`：登入狀態與路由保護。
3. `frontend/src/pages/QueryPageRouter.jsx`：依 URL 分流到 ICD / LOINC / Medication。
4. `frontend/src/pages/IcdPage.jsx`、`LoincPage.jsx`、`MedicationPage.jsx`：各查詢頁入口。
5. `frontend/src/features/shared/components/TerminologyWorkbench.jsx`：共用查詢主畫面。
6. 各模組 hooks：`useIcdSearch`、`useLoincSearch`、`useMedicationSearch`。
7. 各模組 api：`icdSearchApi`、`loincSearchApi`、`medicationSearchApi`。
8. `frontend/src/shared/api/client.js`：前端與後端 API 的共用連線設定。
9. `frontend/src/styles/`：最後再調整畫面樣式。

### 前端目前優點

- ICD、LOINC、Medication 已經分到獨立 feature。
- shared 元件與 hooks 已獨立，避免三個頁面重複寫一樣的查詢畫面。
- API client 統一放在 `shared/api/client.js`，後續改 API base URL 比較安全。

### 前端需要注意

- `frontend/.env.development` 是本機開發用，正式部署時要確認 `VITE_API_BASE` 指到正確後端。
- `frontend/package.json` 目前使用 React 19、React Router 7、Vite 8；其他環境重裝依賴時要以 package-lock 為準。
- build 測試在目前解壓環境失敗，原因是打包進 ZIP 的 node_modules 缺少 Linux 原生 optional dependency，不代表前端原始碼一定壞掉。建議重新執行 `npm install` 後再 build。

## 4. 後端分類結果

後端目前採用：

```text
backend/src/
├── app.js               # Express app、API 掛載、health/debug route
├── server.js            # 啟動 server 與 DB 連線
├── config/              # MongoDB 連線設定
├── constants/           # collection 名稱與系統常數
├── routes/              # API route layer
├── controllers/         # request / response 控制層
├── services/            # 對外統一 service facade
├── features/            # 各醫療碼系統實作邏輯
│   ├── icd/
│   ├── loinc/
│   ├── medication/
│   └── shared/
├── middleware/          # JWT 驗證
├── models/              # Mongoose model
└── utils/               # 共用工具函式
```

### 後端功能排序

建議閱讀 / 維護順序如下：

1. `backend/src/server.js`：啟動後端。
2. `backend/src/app.js`：Express middleware 與 API 路由掛載。
3. `backend/src/config/db.js`：MongoDB 連線與資料庫名稱統一設定。
4. `backend/src/routes/*.js`：API endpoint 分類。
5. `backend/src/controllers/*.js`：接收 request、呼叫 service、回傳 response。
6. `backend/src/services/search.service.js`：查詢功能的總入口。
7. `backend/src/features/icd/services/*`：ICD 搜尋與樹狀分類。
8. `backend/src/features/loinc/services/*`：LOINC 搜尋與樹狀分類。
9. `backend/src/features/medication/services/*`：藥品搜尋與樹狀分類。
10. `backend/src/services/mapping.service.js`：ICD 對照 mapping。
11. `backend/src/services/favorite.service.js`：收藏功能。
12. `backend/src/scripts/`、`backend/database/`：資料匯入與初始化。

### 後端目前優點

- 已把搜尋、樹狀資料、mapping、favorites 拆成 route/controller/service。
- ICD、LOINC、Medication 的核心邏輯已放到 features 裡。
- DB 設定已強制使用 `search_system_db`，可降低連到舊資料庫的風險。
- 有 `/api/health` 與 `/api/debug/db`，方便確認後端與資料庫狀態。

### 後端需要注意

- `backend/.env.example` 裡的 `JWT_SECRET=change-this-secret`、`ADMIN_REGISTER_CODE=ADMIN123` 只能當範例，正式環境一定要改。
- `backend/src/routes/auth.js` 目前同時包含 route 與 auth 邏輯，未來可再拆成 `controllers/auth.controller.js` 與 `services/auth.service.js`。
- `backend/src/controllers/tree.controller.js` 有 debug log，開發期可保留，正式環境可改成 logger 或移除。

## 5. API 分類排序

| 類別 | 前端呼叫位置 | 後端 route | 後端 controller | 後端 service |
|---|---|---|---|---|
| 登入 / 註冊 | `shared/api/authApi.js` | `/api/auth` | 目前在 `routes/auth.js` | 目前尚未拆出 |
| 搜尋 | 各 feature api | `/api/search` | `search.controller.js` | `search.service.js` |
| 樹狀資料 | shared hooks / api | `/api/tree` | `tree.controller.js` | `tree.service.js` |
| 對照 mapping | `features/shared/api/terminologyApi.js` | `/api/mapping` | `mapping.controller.js` | `mapping.service.js` |
| 收藏 | `features/shared/api/favoritesApi.js` | `/api/favorites` | `favorite.controller.js` | `favorite.service.js` |
| 健康檢查 | 瀏覽器 / curl | `/api/health` | `app.js` | `config/db.js` |
| DB debug | 瀏覽器 / curl | `/api/debug/db` | `app.js` | `config/db.js` |

## 6. 建議的程式分類規則

新增 ICD 功能時：

```text
frontend/src/features/icd/
backend/src/features/icd/
```

新增 LOINC 功能時：

```text
frontend/src/features/loinc/
backend/src/features/loinc/
```

新增藥品功能時：

```text
frontend/src/features/medication/
backend/src/features/medication/
```

三個系統都會用到的東西：

```text
frontend/src/features/shared/     # 查詢工作台相關共用邏輯
frontend/src/shared/              # 全站共用 API、元件、工具
backend/src/features/shared/      # 後端查詢共用邏輯
backend/src/utils/                # 後端純工具函式
```

資料匯入、初始化、維護腳本：

```text
backend/scripts/
backend/database/
```

文件與歷史紀錄：

```text
docs/                  # 現行文件
docs/archive/          # 舊版整理紀錄與歷史備份
```

## 7. 建議的下一步整理

### 必做

1. 不要把 `frontend/node_modules`、`backend/node_modules` 打包進 ZIP。
2. 下載後在各自資料夾重新安裝依賴：

```bash
cd backend
npm install

cd ../frontend
npm install
```

3. 再測試：

```bash
cd backend
npm run start

cd ../frontend
npm run build
```

### 建議做

1. 把 `backend/src/routes/auth.js` 拆成 route / controller / service 三層。
2. 把正式環境的密碼、JWT_SECRET、ADMIN_REGISTER_CODE 全部放在真正的 `.env`，不要寫死。
3. 補一份 API 文件，列出 `/api/search`、`/api/tree`、`/api/mapping`、`/api/favorites` 的 request / response 範例。
4. 新增簡單測試，例如搜尋 ICD10、LOINC、Medication 的 smoke test。

## 8. 最終結論

此版 `search_systenV2` 已經比早期架構清楚很多，主架構可以保留。現在最重要不是再大搬家，而是「維持分類規則」與「移除打包進來的 node_modules」。

推薦最終維護方向：

```text
frontend/src/features = 前端主要功能分類
backend/src/features  = 後端主要醫療碼邏輯分類
shared                = 共用元件 / 共用工具 / 共用查詢邏輯
docs                  = 現行文件
archive               = 歷史文件
node_modules           = 不進 Git、不進 ZIP、不交付
```
