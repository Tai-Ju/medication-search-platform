import { useState } from "react";
import { login, register } from "../shared/api/authApi";

const DEMO_USER = "demo";
const DEMO_PASS = import.meta.env.VITE_DEMO_PASS || "demo1234";

function LoginPage({ role, setRole, onLoginSuccess }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isRegister, setIsRegister] = useState(false);
  const [registerCode, setRegisterCode] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resetMessages = () => {
    setErrorMessage("");
    setSuccessMessage("");
  };

  const finishLogin = (data) => {
    onLoginSuccess({
      role: data.user.role,
      account: data.user.username,
      userId: data.user.id,
      token: data.token,
    });
  };

  const handleLogin = async () => {
    resetMessages();

    if (!username.trim() || !password) {
      setErrorMessage("請輸入帳號與密碼");
      return;
    }

    try {
      setIsSubmitting(true);

      const data = await login({
        username: username.trim(),
        password,
        role,
      });

      setSuccessMessage("登入成功");
      finishLogin(data);
    } catch (err) {
      setErrorMessage(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async () => {
    resetMessages();

    if (!username.trim() || !password) {
      setErrorMessage("請填寫完整資料");
      return;
    }

    try {
      setIsSubmitting(true);

      const data = await register({
        username: username.trim(),
        password,
        role,
        registerCode,
      });

      setSuccessMessage("註冊成功");
      finishLogin(data);
    } catch (err) {
      setErrorMessage(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="page login-page">
      <div className="login-card">
        <h1 className="title">醫療查詢系統登入</h1>
        <p className="subtitle">請選擇身份並登入系統</p>

        {/* 內網示範用：帳號密碼直接寫在登入頁（2026-12-11 主管同意前先這樣；正式開放前要換掉並拿掉這塊） */}
        <div
          style={{ background: "#fff4dc", border: "1px dashed #f59e0b", borderRadius: 12, padding: "10px 14px", margin: "4px 0 14px", fontSize: 14, color: "#7a4a05", lineHeight: 1.7 }}
        >
          <b>示範帳號</b> · 帳號 <code>{DEMO_USER}</code> · 密碼 <code>{DEMO_PASS}</code> · 身份選「使用者」
          <button
            type="button"
            className="link-btn"
            style={{ marginLeft: 8, padding: 0 }}
            disabled={isSubmitting}
            onClick={() => { setRole("user"); setIsRegister(false); setUsername(DEMO_USER); setPassword(DEMO_PASS); resetMessages(); }}
          >
            帶入
          </button>
        </div>

        <div className="role-switch">
          <button
            type="button"
            className={role === "user" ? "role-btn active" : "role-btn"}
            onClick={() => setRole("user")}
            disabled={isSubmitting}
          >
            使用者
          </button>

          <button
            type="button"
            className={role === "admin" ? "role-btn active" : "role-btn"}
            onClick={() => setRole("admin")}
            disabled={isSubmitting}
          >
            管理員
          </button>
        </div>

        {errorMessage && <div className="error-text">{errorMessage}</div>}
        {successMessage && <div className="success-text">{successMessage}</div>}

        <div className="form-group">
          <label>帳號</label>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="請輸入帳號"
            disabled={isSubmitting}
          />
        </div>

        <div className="form-group">
          <label>密碼</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !isSubmitting) (isRegister ? handleRegister : handleLogin)(); }}
            placeholder="請輸入密碼"
            disabled={isSubmitting}
          />
        </div>

        {isRegister && role === "admin" && (
          <div className="form-group">
            <label>管理員驗證碼</label>
            <input
              value={registerCode}
              onChange={(e) => setRegisterCode(e.target.value)}
              placeholder="請輸入管理員驗證碼"
              disabled={isSubmitting}
            />
          </div>
        )}

        {!isRegister ? (
          <button
            className="primary-btn"
            type="button"
            onClick={handleLogin}
            disabled={isSubmitting}
          >
            {isSubmitting ? "登入中..." : "登入"}
          </button>
        ) : (
          <button
            className="primary-btn"
            type="button"
            onClick={handleRegister}
            disabled={isSubmitting}
          >
            {isSubmitting ? "註冊中..." : "註冊"}
          </button>
        )}

        <button
          className="link-btn"
          type="button"
          disabled={isSubmitting}
          onClick={() => {
            setIsRegister(!isRegister);
            resetMessages();
          }}
        >
          {!isRegister ? "沒有帳號？前往註冊" : "已有帳號？返回登入"}
        </button>
      </div>
    </div>
  );
}

export default LoginPage;