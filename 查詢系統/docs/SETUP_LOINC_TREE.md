# LOINC Tree setup

## 目前架構
- `taiwan-health-mcp-app` 本身不再內建 LOINC 資料檔
- React / Express 只會透過 MongoDB 讀 LOINC tree 與 LOINC terms
- **LOINC 資料庫不要分開，統一使用 search_system_db**，預設使用 `LOINC_DB_NAME=search_system_db`
- App 自己的使用者、收藏、mapping 仍使用 `APP_DB_NAME`

## 後端資料庫設定
`server/.env` 目前支援：

```bash
MONGO_URI=mongodb://使用者:密碼@主機:埠/?authSource=admin&directConnection=true
APP_DB_NAME=search_system_db
LOINC_DB_NAME=search_system_db
PORT=5000
JWT_SECRET=your-super-secret-key
ADMIN_REGISTER_CODE=ADMIN123
```

現在後端固定使用 `SEARCH_SYSTEM_DB_NAME=search_system_db`，不再分開讀其他 DB。

## 匯入 LOINC 到 search_system_db
在專案根目錄執行：

```bash
chmod +x server/scripts/import-loinc-mongo.sh
./server/scripts/import-loinc-mongo.sh /path/to/LOINC_db
```

也可以先指定：

```bash
export MONGO_URI='mongodb://使用者:密碼@主機:埠/?authSource=admin&directConnection=true'
export APP_DB_NAME='search_system_db'
export LOINC_DB_NAME='search_system_db'
```

## 啟動
```bash
cd server && npm start
cd .. && npm run dev
```

## API 行為
- `/api/tree?type=LOINC&hierarchy=...` 會讀 `search_system_db`
- `/api/search` 當 `type=LOINC` 時，也會讀 `search_system_db`
- ICD / auth / favorites / mapping 也讀 `search_system_db`

## 驗證
打開：
- `/api/health`

你會看到：
- `appDbName`
- `loincDbName`

## 前端頁面
- `/loinc`
- 左側會顯示 LOINC 分類樹
- 上方可切換：Component By System / Component / Class / System / Method / Document Ontology / Panels
