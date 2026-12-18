// 前端只透過這個位址跟後端說話，不直接讀資料庫。
// 部署版（npm run build）讀 .env.production，VITE_API_BASE 是空的：畫面和 API 同一個網址。
const RAW_API_BASE = import.meta.env.VITE_API_BASE;
const API_BASE = (RAW_API_BASE === undefined ? "http://127.0.0.1:8603" : RAW_API_BASE).replace(/\/$/, "");

export default API_BASE;

async function parseJsonSafely(res) {
  const contentType = res.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    return {};
  }

  try {
    return await res.json();
  } catch {
    return {};
  }
}

function getAuthToken() {
  try {
    const savedSession = JSON.parse(
      localStorage.getItem("currentSession") || "null"
    );
    return savedSession?.token || "";
  } catch {
    return "";
  }
}

export async function apiRequest(path, options = {}) {
  const token = getAuthToken();

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: options.method || "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
      credentials: "include",
      ...options,
    });

    const data = await parseJsonSafely(res);

    if (!res.ok) {
      if (res.status === 401) {
        localStorage.removeItem("currentSession");
      }

      throw new Error(
        data.message || data.error || `${res.status} ${res.statusText}`
      );
    }

    return data;
  } catch (error) {
    // 這種通常就是後端連不到 / CORS / 網路問題
    if (error instanceof TypeError) {
      throw new Error(
        `無法連線到後端 API：${API_BASE || window.location.origin}，請確認新版 backend 是否有啟動，以及前端 VITE_API_BASE 是否沒有指到舊後端。`
      );
    }

    throw error;
  }
}

export async function getDataVersion() {
  return apiRequest("/api/meta/data-version");
}

export function getApiBase() {
  return API_BASE;
}
