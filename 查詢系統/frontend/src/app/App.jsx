import { useEffect, useState } from "react";
import {
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import "../styles/layout.css";
import LoginPage from "../pages/LoginPage";
import QueryPageRouter from "../pages/QueryPageRouter";

const BYPASS_LOGIN = false;

function getStoredSession() {
  try {
    const savedSession = JSON.parse(
      localStorage.getItem("currentSession") || "null"
    );

    if (savedSession?.token) {
      return {
        isLoggedIn: true,
        role: savedSession.role || "user",
        account: savedSession.account || "",
        userId: savedSession.userId || "",
        token: savedSession.token,
      };
    }
  } catch (error) {
    console.error("讀取登入資訊失敗：", error);
  }

  return {
    isLoggedIn: false,
    role: "user",
    account: "",
    userId: "",
    token: "",
  };
}

function RequireAuth({ isLoggedIn, children }) {
  const location = useLocation();

  if (!isLoggedIn) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return children;
}

function App() {
  const navigate = useNavigate();
  const location = useLocation();

  const [isLoggedIn, setIsLoggedIn] = useState(BYPASS_LOGIN);
  const [role, setRole] = useState("user");
  const [account, setAccount] = useState("");
  const [userId, setUserId] = useState("");
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => {
    if (BYPASS_LOGIN) {
      setIsLoggedIn(true);
      setRole("admin");
      setAccount("test_user");
      setUserId("bypass-user");
      setSessionReady(true);
      return;
    }

    const session = getStoredSession();

    if (session.isLoggedIn) {
      setIsLoggedIn(true);
      setRole(session.role);
      setAccount(session.account);
      setUserId(session.userId);
    } else {
      localStorage.removeItem("currentSession");
      setIsLoggedIn(false);
      setRole("user");
      setAccount("");
      setUserId("");
    }

    setSessionReady(true);
  }, []);

  const handleLoginSuccess = ({ role, account, userId, token }) => {
    const nextRole = role || "user";
    const nextAccount = account || "";
    const nextUserId = userId || "";

    setIsLoggedIn(true);
    setRole(nextRole);
    setAccount(nextAccount);
    setUserId(nextUserId);

    localStorage.setItem(
      "currentSession",
      JSON.stringify({
        role: nextRole,
        account: nextAccount,
        userId: nextUserId,
        token,
      })
    );

    const redirectTo = location.state?.from?.pathname || "/";
    navigate(redirectTo, { replace: true });
  };

  const handleLogout = () => {
    localStorage.removeItem("currentSession");
    localStorage.removeItem("token");
    localStorage.removeItem("user");

    setIsLoggedIn(false);
    setRole("user");
    setAccount("");
    setUserId("");

    navigate("/login", { replace: true });
  };

  if (!sessionReady) {
    return null;
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={
          isLoggedIn ? (
            <Navigate to="/" replace />
          ) : (
            <LoginPage
              role={role}
              setRole={setRole}
              onLoginSuccess={handleLoginSuccess}
            />
          )
        }
      />

      <Route
        path="/"
        element={
          <RequireAuth isLoggedIn={isLoggedIn}>
            <QueryPageRouter
              role={role}
              account={account}
              userId={userId}
              onLogout={handleLogout}
            />
          </RequireAuth>
        }
      />

      <Route
        path="/:system"
        element={
          <RequireAuth isLoggedIn={isLoggedIn}>
            <QueryPageRouter
              role={role}
              account={account}
              userId={userId}
              onLogout={handleLogout}
            />
          </RequireAuth>
        }
      />

      <Route
        path="/:system/:code"
        element={
          <RequireAuth isLoggedIn={isLoggedIn}>
            <QueryPageRouter
              role={role}
              account={account}
              userId={userId}
              onLogout={handleLogout}
            />
          </RequireAuth>
        }
      />

      <Route
        path="*"
        element={
          isLoggedIn ? (
            <Navigate to="/" replace />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
    </Routes>
  );
}

export default App;