# Database Layer / MongoDB 分類架構

本專案統一使用一個 MongoDB database：

```txt
search_system_db
├── ICD_DB.ICD9
├── ICD_DB.ICD10
├── ICD_DB.ICD11
├── ICD_DB.ICD_9_10_11
├── ICD_DB.map_icd9_to_icd10
├── ICD_DB.map_icd10_to_icd11
│
├── Loinc_DB.loinc_parts
├── Loinc_DB.loinc_terms
├── Loinc_DB.loinc_term_paths
├── Loinc_DB.loinc_tree_nodes
│
├── Medication_DB.medications
├── Medication_DB.medication_codings
├── Medication_DB.atc_codes
│
├── USER_DB.users
├── USER_DB.favorites
│
├── Query_History_DB.query_histories
└── System_DB.import_logs
```

MongoDB 實際結構只有 `database -> collection`，所以 `ICD_DB.ICD10` 這種名稱是 collection 名稱。MongoDB Compass 會把點號顯示得像資料夾分類。

## 環境設定

```env
MONGO_HOST=REMOTE_SERVER_IP
MONGO_PORT=2700
MONGO_USER=admin
MONGO_PASS=自己的密碼
MONGO_AUTH_SOURCE=admin
SEARCH_SYSTEM_DB_NAME=search_system_db
APP_DB_NAME=search_system_db
LOINC_DB_NAME=search_system_db
```

## 初始化

```bash
cd backend
npm install
npm run db:init
```

初始化程式：

```txt
backend/database/init_search_system_db.js
```

## 程式對應

主要 collection 名稱集中在：

```txt
backend/src/constants/collections.js
backend/src/constants/databaseCollections.js
```
