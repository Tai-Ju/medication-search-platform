# 用藥查詢平台（Medication Search Platform）

給研究團隊用的台灣藥品查詢與「案件藥品清單」產生平台：
查詢全台藥品（許可證、健保、ATC）、對應 RxNorm，並把研究計畫書（IFR）裡的 ATC 寫法自動解析成統計用的健保藥品代碼清單。

🌐 線上預覽：[tai-ju.github.io/medication-search-platform/demo](https://tai-ju.github.io/medication-search-platform/demo/)（瀏覽器內模擬後端的示範版）

> 本 repo 為去識別化版本：已移除所有機構資訊、內網位址、帳號密碼、真實案件資料與原始資料檔。

## 架構

| 目錄 | 內容 |
|---|---|
| `查詢系統/frontend` | React + Vite 前端：藥品查詢、詳細資料、進階查詢式、IFR 拖拉上傳與匯出 |
| `查詢系統/backend` | Node.js + Express API、JWT 登入、MongoDB；FHIR Medication 輸出、ICD/LOINC 查詢 |
| `查詢系統/backend/scripts` | RxNorm／DailyMed 匯入、字典同步、MongoDB 備份、IFR 解析（Python） |
| `藥物字典` | Python：整合食藥署許可證、健保藥品檔、WHO ATC，建成藥物字典並對應 RxNorm |
| `demo` | 線上預覽用的單頁示範（後端在瀏覽器內模擬，部署在 GitHub Pages） |
| `查詢系統/部署` | Docker Compose 部署腳本 |

## 資料來源（需自行下載，不附在 repo）

- 衛生福利部食品藥物管理署 開放資料（藥品許可證）
- 衛生福利部中央健康保險署 健保用藥品項
- WHO ATC/DDD Index（依 WHO 授權條款取得）
- NLM RxNorm（需 UMLS 授權）

## 啟動

```bash
cp 查詢系統/backend/.env.example 查詢系統/backend/.env   # 填入自己的 JWT_SECRET 等
cd 查詢系統 && docker compose up -d
```

## 致謝

本專案整合自兩個既有工具並延伸開發：Search System（查詢系統）與藥物字典。
