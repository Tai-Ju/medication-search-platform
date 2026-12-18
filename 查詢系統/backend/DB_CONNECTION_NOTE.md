# MongoDB 連線設定說明

目前後端已統一強制使用：

```txt
search_system_db
```

也就是登入、註冊、收藏、LOINC、ICD 查詢都會連到同一個 database，不再使用 `medical_db`。

## 遠端伺服器 MongoDB

如果 MongoDB 是放在遠端伺服器，`backend/.env` 不能寫：

```env
MONGO_HOST=127.0.0.1
```

因為後端是在你的 Windows 本機執行，`127.0.0.1` 代表你的電腦，不是遠端伺服器。

請改成：

```env
MONGO_HOST=遠端伺服器IP
MONGO_PORT=2700
MONGO_USER=admin
MONGO_PASS=自己的密碼
MONGO_AUTH_SOURCE=admin
MONGO_DIRECT_CONNECTION=true
SEARCH_SYSTEM_DB_NAME=search_system_db
```

例如：

```env
MONGO_HOST=你的主機IP
MONGO_PORT=2700
```

## 如果 Compass 是透過 SSH tunnel 連線

如果你在 Compass 看到的是 `127.0.0.1:2700`，但實際 MongoDB 在遠端，代表 Compass 可能自己開了 SSH tunnel。

Node.js 後端不會自動使用 Compass 的 tunnel。你需要另外開 tunnel：

```bash
ssh -L 2700:127.0.0.1:2700 使用者名稱@遠端伺服器IP
```

這個 tunnel 開著時，後端才可以使用：

```env
MONGO_HOST=127.0.0.1
MONGO_PORT=2700
```

## 驗證後端連線

啟動後端：

```powershell
cd backend
npm start
```

成功後開：

```txt
http://localhost:5000/api/debug/db
```

正常會看到：

```json
"actualDbName": "search_system_db"
```
