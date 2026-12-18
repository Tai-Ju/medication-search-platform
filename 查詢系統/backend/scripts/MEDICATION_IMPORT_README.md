# 藥物資料匯入說明

目前後端已支援 `MEDICATION` 類型查詢，預設讀取 MongoDB：

```text
search_system_db.Medication_DB.medication_item
```

前端網址：

```text
http://localhost:5173/medication
```

API 測試：

```bash
curl -X POST http://localhost:5000/api/search \
  -H "Content-Type: application/json" \
  -d '{"type":"MEDICATION","keyword":"metformin","field":"all"}'
```

建議 CSV 欄位：

```text
code,nhi_code,tfda_code,atc_code,name,en,ingredient,manufacturer,dosage_form,strength,route,indication,search_text
```

MongoDB 匯入範例：

```bash
mongoimport \
  --uri "mongodb://使用者:密碼@主機:埠/?authSource=admin&directConnection=true" \
  --db search_system_db \
  --collection medications \
  --type csv \
  --headerline \
  --drop \
  ./medications.csv
```


## 本版已更新的 JSON 匯入方式

已放入三個藥物資料檔：

```text
backend/database/imports/search_system_db.Medication_DB.medication_item.json
backend/database/imports/search_system_db.Medication_DB.medication_coding.json
backend/database/imports/search_system_db.Medication_DB.atc_code.json
```

匯入 MongoDB：

```bash
cd backend
npm run db:init
npm run db:import-medication
```

匯入後主要 collection：

```text
Medication_DB.medication_item
Medication_DB.medication_coding
Medication_DB.atc_code
```

前端 MEDICATION 搜尋已支援 `name_zh`、`name_en`、`nhi_code`、`atc_code`、`ingredient`、`vendor`、`manufacturer` 等欄位。
