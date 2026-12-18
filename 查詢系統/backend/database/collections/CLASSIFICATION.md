# Collection Classification

新版統一 database 名稱：`search_system_db`。

| 功能 | Collection | 說明 |
|---|---|---|
| ICD9 | `ICD_DB.ICD9` | ICD-9 主資料 |
| ICD10 | `ICD_DB.ICD10` | ICD-10 主資料 |
| ICD11 | `ICD_DB.ICD11` | ICD-11 主資料 |
| ICD 對照 | `ICD_DB.ICD_9_10_11` | ICD9 / ICD10 / ICD11 串接對照 |
| ICD9→ICD10 | `ICD_DB.map_icd9_to_icd10` | ICD9 對應 ICD10 |
| ICD10→ICD11 | `ICD_DB.map_icd10_to_icd11` | ICD10 對應 ICD11 |
| LOINC Terms | `Loinc_DB.loinc_terms` | LOINC code 主資料 |
| LOINC Tree | `Loinc_DB.loinc_tree_nodes` | LOINC 樹狀節點 |
| LOINC Paths | `Loinc_DB.loinc_term_paths` | LOINC code 路徑 |
| LOINC Parts | `Loinc_DB.loinc_parts` | LOINC parts |
| Medication | `Medication_DB.medications` | 藥品主資料 |
| Medication Coding | `Medication_DB.medication_codings` | 藥品 coding |
| ATC | `Medication_DB.atc_codes` | ATC code |
| Users | `USER_DB.users` | 使用者帳號 |
| Favorites | `USER_DB.favorites` | 使用者收藏 |
| Query History | `Query_History_DB.query_histories` | 查詢紀錄 |
| Import Logs | `System_DB.import_logs` | 匯入紀錄 |
