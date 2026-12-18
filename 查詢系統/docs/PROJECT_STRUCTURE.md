# Project Structure

此版本已將專案整理為前後端分離架構：

```txt
search_systen/
├── docs/                  # 文件
├── frontend/              # React / Vite 前端
│   ├── public/
│   ├── src/
│   │   ├── app/           # App.jsx、main.jsx、路由入口
│   │   ├── pages/         # 頁面層
│   │   ├── features/      # icd、loinc、medication、shared 功能模組
│   │   ├── shared/        # 共用 api、components、hooks、utils、constants
│   │   └── styles/        # base、layout、components、pages CSS
│   ├── package.json
│   └── vite.config.js
├── backend/               # Node / Express 後端
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── controllers/
│   │   ├── services/
│   │   ├── features/
│   │   └── utils/
│   ├── scripts/
│   ├── database/
│   └── package.json
├── docker/                # Docker / nginx 設定
├── README.md
└── docker-compose.yml
```

整理原則：

- 前端以 `src/features` 為主架構。
- 舊的 `src/api`、`src/hooks`、`src/handlers`、`src/utils` 已整併到 `src/shared`。
- 後端由原本 `server/` 改為 `backend/`，主程式放入 `backend/src/`。
- `dist/` 不再放入專案原始碼，只作為 build 產物。
- 文件統一收斂到 `docs/`。

## 延伸文件

- `docs/DATA_LAYER_ARCHITECTURE.md`：說明前端、後端、資料庫、腳本與部署的資料分層架構。
- `docs/LAYERED_ARCHITECTURE.md`：說明目前建議採用的分層架構。
- `backend/database/README.md`：說明 MongoDB `search_system_db` 與分類 collection。
