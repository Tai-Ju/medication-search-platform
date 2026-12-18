# 查詢系統

畫面和資料程式是分開的。

| | 前端 | 後端 |
| --- | --- | --- |
| 資料夾 | `frontend` | `backend` |
| 做什麼 | 登入頁、查詢頁 | 讀資料庫，回答查詢 |
| 網址 | http://localhost:5173/ | http://127.0.0.1:8603 |
| 怎麼開 | 看 `合併\啟動前端.txt` | 看 `合併\啟動後端.txt` |

前端不會自己讀資料庫。它把請求送到後端，後端再讀 `search_system_db`。

## 後端程式怎麼分

`backend/src/routes` 只接收網址。真正查資料的程式在 `backend/src/features`，和前端的功能對得起來：

- `features/icd`：ICD-9、ICD-10、ICD-11
- `features/loinc`：LOINC
- `features/medication`：健保藥和 WHO ATC
- `routes/auth.js`：登入、註冊
- `routes/favorite.routes.js`：收藏
- `routes/mapping.routes.js`：ICD 對照

## 前端程式怎麼分

- `frontend/src/pages`：登入頁和三個查詢頁
- `frontend/src/features/icd`、`loinc`、`medication`：各頁自己的查詢
- `frontend/src/shared`：全站共用的連線和畫面元件
