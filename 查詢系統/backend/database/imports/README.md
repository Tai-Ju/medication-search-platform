# Database import files

這個資料夾原本放大型 MongoDB 匯入 JSON，例如：

- `search_system_db.Medication_DB.medication_item.json`
- `search_system_db.Medication_DB.medication_coding.json`
- `search_system_db.Medication_DB.atc_code.json`

整理版 zip 以「程式碼維護」為主，已先移除大型資料檔，避免專案過大。
需要匯入資料時，請從原始資料包或備份把 JSON 放回此資料夾，再執行：

```bash
cd backend
npm run db:import-medication
```
