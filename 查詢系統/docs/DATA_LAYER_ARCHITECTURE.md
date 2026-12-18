# 資料分層架構說明

本文件用來說明 `search_systen` 專案的資料分層與資料流向。  
目前專案已整理成前後端分離架構，建議之後都依照「頁面層、功能層、共用層、API 層、服務層、資料層」來分類。

---

## 1. 整體分層架構

```txt
search_systen/
├── docs/                         # 文件層：架構、分類、部署、資料匯入說明
├── frontend/                     # 前端層：React / Vite 使用者介面
├── backend/                      # 後端層：Node.js / Express API 與資料處理
├── docker/                       # 部署層：Docker、nginx 設定
├── README.md                     # 專案入口說明
└── docker-compose.yml            # 前後端與服務啟動設定
```

### 分層概念

| 層級 | 資料夾 | 負責內容 |
|---|---|---|
| 文件層 | `docs/` | 專案架構、API、資料匯入、重構紀錄 |
| 前端層 | `frontend/` | 畫面、頁面、元件、前端 API 呼叫 |
| 後端層 | `backend/` | API route、controller、service、資料庫查詢 |
| 資料層 | `backend/database/` | collection 規劃、匯入資料、資料格式說明 |
| 腳本層 | `backend/scripts/` | LOINC、Medication 等資料匯入腳本 |
| 部署層 | `docker/` | nginx、Dockerfile、compose 設定 |

---

## 2. 前端資料分層

前端建議以 `features` 為功能主架構，`shared` 放跨功能共用的東西。

```txt
frontend/src/
├── app/                          # 應用程式入口層
│   ├── App.jsx                   # 全域 App 與 Router 設定
│   └── main.jsx                  # React 掛載入口
│
├── pages/                        # 頁面層：對應網址與頁面入口
│   ├── IcdPage.jsx               # ICD 頁面入口
│   ├── LoincPage.jsx             # LOINC 頁面入口
│   ├── MedicationPage.jsx        # 藥物頁面入口
│   ├── QueryPage.jsx             # 查詢首頁
│   └── QueryPageRouter.jsx       # 查詢頁路由分流
│
├── features/                     # 功能模組層：依功能分類
│   ├── icd/                      # ICD 查詢功能
│   │   ├── api/                  # ICD 專用 API 呼叫
│   │   ├── components/           # ICD 專用元件
│   │   ├── handlers/             # ICD 資料整理與事件處理
│   │   └── hooks/                # ICD 專用狀態邏輯
│   │
│   ├── loinc/                    # LOINC 查詢功能
│   │   ├── api/
│   │   ├── components/
│   │   ├── handlers/
│   │   └── hooks/
│   │
│   ├── medication/               # 藥物查詢功能
│   │   ├── api/
│   │   ├── components/
│   │   ├── handlers/
│   │   └── hooks/
│   │
│   └── shared/                   # 功能模組共用層
│       ├── api/                  # terminology、favorites 等共用 API
│       ├── components/           # 共用查詢工作台元件
│       ├── config/               # moduleConfigs.js 模組設定
│       └── hooks/                # useTree、useFavorites、useModuleSearch 等
│
├── shared/                       # 全站共用層
│   ├── api/                      # API client、auth、search、favorite 封裝
│   ├── components/               # 全站共用 UI 元件
│   ├── constants/                # terminology 常數
│   ├── hooks/                    # 全站共用 hooks
│   └── utils/                    # 路由、資料轉換、tree path 等工具
│
├── styles/                       # 樣式層
│   ├── base.css                  # 基礎樣式
│   ├── layout.css                # 版面樣式
│   ├── components.css            # 共用元件樣式
│   └── pages/                    # 頁面樣式
│
└── assets/                       # 靜態資源層
    ├── ckdSymptoms.json
    ├── hero.png
    └── icons / svg
```

### 前端分層職責

| 層級 | 放置位置 | 說明 |
|---|---|---|
| App 層 | `src/app/` | 專案啟動、全域路由、Provider |
| Page 層 | `src/pages/` | 一個頁面一個入口，不放太多業務邏輯 |
| Feature 層 | `src/features/<module>/` | ICD、LOINC、Medication 各自功能邏輯 |
| Feature shared 層 | `src/features/shared/` | 醫療查詢模組共用工作台、設定與 hooks |
| Global shared 層 | `src/shared/` | 全站共用元件、API client、utils |
| Style 層 | `src/styles/` | 樣式集中管理 |
| Assets 層 | `src/assets/` | 圖片、JSON、icon、靜態資源 |

---

## 3. 後端資料分層

後端目前使用 Express 架構，建議保留 route → controller → service → database 的資料流。

```txt
backend/
├── src/
│   ├── server.js                 # 啟動伺服器
│   ├── app.js                    # Express app 設定與 middleware 掛載
│   │
│   ├── config/                   # 設定層
│   │   └── db.js                 # MongoDB 連線設定
│   │
│   ├── constants/                # 常數層
│   │   └── collections.js        # MongoDB collection 名稱對應
│   │
│   ├── routes/                   # 路由層：定義 API URL
│   │   ├── auth.js
│   │   ├── search.routes.js
│   │   ├── tree.routes.js
│   │   ├── mapping.routes.js
│   │   └── favorite.routes.js
│   │
│   ├── controllers/              # 控制層：處理 req / res
│   │   ├── search.controller.js
│   │   ├── tree.controller.js
│   │   ├── mapping.controller.js
│   │   └── favorite.controller.js
│   │
│   ├── services/                 # 服務層：主要查詢與資料處理邏輯
│   │   ├── search.service.js
│   │   ├── tree.service.js
│   │   ├── mapping.service.js
│   │   └── favorite.service.js
│   │
│   ├── models/                   # 模型層
│   │   └── User.js
│   │
│   ├── middleware/               # 中介層
│   │   └── auth.js
│   │
│   ├── utils/                    # 工具層
│   │   ├── code.js
│   │   ├── common.js
│   │   └── treeCache.js
│   │
│   └── features/                 # 後端功能說明 / 未來可模組化區
│       ├── icd/
│       ├── loinc/
│       ├── medication/
│       ├── search/
│       └── shared/
│
├── database/                     # 資料庫資料層
│   ├── collections/              # collection 規劃或範例資料
│   ├── imports/                  # 匯入用資料檔
│   └── README.md
│
├── scripts/                      # 資料匯入腳本
│   ├── import-loinc-mongo.sh
│   ├── import_loinc_tree_map.js
│   ├── import_loinc_tree_nodes.js
│   ├── LOINC_TREE_IMPORT_README.md
│   └── MEDICATION_IMPORT_README.md
│
├── Dockerfile
├── package.json
└── .env
```

### 後端分層職責

| 層級 | 放置位置 | 說明 |
|---|---|---|
| Entry 層 | `server.js`, `app.js` | 啟動 Express 與掛載路由 |
| Config 層 | `config/` | 資料庫、環境設定 |
| Route 層 | `routes/` | 定義 API 網址，不寫複雜邏輯 |
| Controller 層 | `controllers/` | 接收 request、回傳 response |
| Service 層 | `services/` | 實際搜尋、樹狀資料、對應、收藏邏輯 |
| Model 層 | `models/` | MongoDB / Mongoose schema |
| Middleware 層 | `middleware/` | 驗證、權限、攔截處理 |
| Utils 層 | `utils/` | 共用工具函式 |
| Database 層 | `database/` | collection、匯入資料、資料格式 |
| Scripts 層 | `scripts/` | 資料匯入與初始化腳本 |

---

## 4. 資料流向

### 查詢資料流

```txt
使用者操作畫面
    ↓
frontend/src/pages/*Page.jsx
    ↓
frontend/src/features/<module>/hooks/use*Search.js
    ↓
frontend/src/features/<module>/api/*SearchApi.js
    ↓
frontend/src/shared/api/client.js
    ↓
backend/src/routes/search.routes.js
    ↓
backend/src/controllers/search.controller.js
    ↓
backend/src/services/search.service.js
    ↓
MongoDB collections
    ↓
回傳結果給前端顯示
```

### 樹狀分類資料流

```txt
TreeSidebar / TerminologyWorkbench
    ↓
useTree / useTerminologyWorkbench
    ↓
terminologyApi.js
    ↓
tree.routes.js
    ↓
tree.controller.js
    ↓
tree.service.js
    ↓
MongoDB tree collections
```

### 收藏資料流

```txt
ResultCard / DetailPanel
    ↓
useFavorites.js
    ↓
favoritesApi.js
    ↓
favorite.routes.js
    ↓
favorite.controller.js
    ↓
favorite.service.js
    ↓
MongoDB favorites collection
```

---

## 5. 模組分層對照

| 功能模組 | 前端 Feature | 前端 API | 後端 Route | 後端 Service | 資料來源 |
|---|---|---|---|---|---|
| ICD | `features/icd/` | `icdSearchApi.js` | `search.routes.js`, `tree.routes.js`, `mapping.routes.js` | `search.service.js`, `tree.service.js`, `mapping.service.js` | `icd9`, `icd10`, `icd11` |
| LOINC | `features/loinc/` | `loincSearchApi.js` | `search.routes.js`, `tree.routes.js` | `search.service.js`, `tree.service.js` | `loinc_terms`, LOINC tree |
| Medication | `features/medication/` | `medicationSearchApi.js` | `search.routes.js` | `search.service.js` | `medications` |
| Favorites | `features/shared/`, `shared/` | `favoritesApi.js` | `favorite.routes.js` | `favorite.service.js` | favorites collection |
| Auth | `shared/api/authApi.js` | `authApi.js` | `auth.js` | route 內處理 / User model | users collection |

---

## 6. 建議後續整理方向

### 6.1 前端建議

目前前端同時有：

```txt
frontend/src/features/shared/
frontend/src/shared/
```

這兩個不是錯誤，但建議定義清楚：

| 資料夾 | 建議用途 |
|---|---|
| `features/shared/` | 只放 ICD / LOINC / Medication 這類查詢模組共用的東西 |
| `shared/` | 放整個前端都可能會用到的全站共用元件與工具 |

例如：

```txt
features/shared/components/TerminologyWorkbench.jsx   # 查詢模組專用，共用工作台
shared/components/ProtectedRoute.jsx                  # 全站共用，登入保護路由
shared/api/client.js                                  # 全站共用，axios / fetch client
```

### 6.2 後端建議

目前後端主要邏輯集中在 `services/search.service.js` 與 `services/tree.service.js`，之後如果功能越來越多，可以慢慢拆成：

```txt
backend/src/features/
├── icd/
│   ├── icd.service.js
│   ├── icd.controller.js
│   └── icd.routes.js
├── loinc/
│   ├── loinc.service.js
│   ├── loinc.controller.js
│   └── loinc.routes.js
├── medication/
│   ├── medication.service.js
│   ├── medication.controller.js
│   └── medication.routes.js
└── shared/
    ├── mongoQuery.js
    └── normalizeResult.js
```

但目前階段可以先維持現有 route / controller / service 架構，不需要一次大搬家。

---

## 7. 新增功能時的放置規則

### 新增一個新的查詢模組，例如 `FHIR Profile`

前端：

```txt
frontend/src/features/fhir-profile/
├── api/fhirProfileApi.js
├── components/FhirProfileHeader.jsx
├── handlers/fhirProfileHelpers.js
├── hooks/useFhirProfileSearch.js
└── README.md
```

頁面入口：

```txt
frontend/src/pages/FhirProfilePage.jsx
```

共用設定：

```txt
frontend/src/features/shared/config/moduleConfigs.js
frontend/src/shared/utils/systemRouting.js
frontend/src/shared/constants/terminology.js
```

後端：

```txt
backend/src/constants/collections.js
backend/src/services/search.service.js
backend/src/routes/search.routes.js
backend/src/controllers/search.controller.js
```

資料庫與匯入：

```txt
backend/database/imports/
backend/scripts/
```

---

## 8. 簡短版結論

目前專案的資料分層可以用這句話說明：

> 前端用 `pages` 負責頁面入口，`features` 負責各醫療模組功能，`shared` 負責共用元件與工具；後端用 `routes → controllers → services → database` 處理 API 資料流，文件與部署設定分別集中在 `docs` 與 `docker`。
