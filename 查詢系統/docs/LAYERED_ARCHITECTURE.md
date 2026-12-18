# Layered Architecture / 分層架構說明

此專案建議採用「前端功能分層 + 後端 API 分層 + 資料庫分類」的架構。

## 專案總覽

```txt
search_systen/
├── frontend/                         # React / Vite 前端
│   └── src/
│       ├── app/                      # App 入口、router、全域設定
│       ├── pages/                    # 頁面層，只負責組合畫面
│       ├── features/                 # 功能模組層
│       │   ├── icd/
│       │   ├── loinc/
│       │   ├── medication/
│       │   └── shared/               # 功能型共用 workbench
│       ├── shared/                   # 全站共用 api、components、hooks、utils
│       └── styles/                   # CSS 樣式
│
├── backend/                          # Express / MongoDB 後端
│   ├── src/
│   │   ├── app.js                    # Express app 設定
│   │   ├── server.js                 # 啟動程式
│   │   ├── config/                   # DB / env 設定
│   │   ├── constants/                # collection / database 常數
│   │   ├── routes/                   # API 路由層
│   │   ├── controllers/              # req / res 控制層
│   │   ├── services/                 # 商業邏輯層
│   │   ├── models/                   # Mongoose model
│   │   ├── middleware/               # auth / error middleware
│   │   ├── utils/                    # 共用工具
│   │   └── features/                 # 後端功能分類說明
│   ├── database/                     # MongoDB 初始化與分類
│   └── scripts/                      # 匯入資料腳本
│
├── docs/                             # 文件
├── docker/                           # Docker / nginx 設定
└── docker-compose.yml
```

## 前端分層

```txt
pages → features → shared
```

- `pages/`：頁面入口，例如 `IcdPage.jsx`、`LoincPage.jsx`。
- `features/`：功能模組，例如 ICD、LOINC、Medication。
- `features/shared/`：給多個 terminology 頁面共用的查詢工作台。
- `shared/`：全站共用元件、API client、hooks、utils。

## 後端分層

```txt
routes → controllers → services → database / models
```

- `routes/`：只定義 API endpoint。
- `controllers/`：處理 request / response。
- `services/`：主要查詢、轉換、比對邏輯。
- `models/`：Mongoose schema，例如 User。
- `config/`：MongoDB 連線設定。
- `constants/`：collection 名稱、資料分類名稱。
- `database/`：初始化 search_system_db 與分類 collection。

## MongoDB 分類

建議使用一個主 database：

```txt
search_system_db
```

並在裡面用 collection 管理資料分類：

```txt
search_system_db
icd_db
medication_db
auth_db
favorites_db
mapping_db
tree_db
```

實際資料 collection 例如：

```txt
loinc_terms
icd9
icd10
icd11
medications
users
favorites
ICD_9_10_11
```

初始化指令：

```bash
cd backend
npm run db:init
```
