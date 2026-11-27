import axios from "axios";

// Same origin by default: Vite (dev), nginx (Docker) and Vercel all serve the API under /api.
export const API_URL = import.meta.env.VITE_API_URL || "/api";

const api = axios.create({ baseURL: API_URL, withCredentials: true });

// The access token lives only in memory (not localStorage), so a malicious script
// can't read it from storage. After a reload it's restored from the httpOnly cookie.
let accessToken = null;
export const setAccessToken = token => { accessToken = token; };
export const getAccessToken = () => accessToken;

api.interceptors.request.use(config => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

// One refresh at a time: if five requests fail together, they all wait for the same refresh.
let refreshing = null;
export function refreshSession() {
  refreshing ??= axios
    .post(`${API_URL}/auth/refresh`, null, { withCredentials: true })
    .then(res => { setAccessToken(res.data.token); return res.data; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

// When the access token has expired, refresh it once and retry the request.
api.interceptors.response.use(
  res => res,
  async err => {
    const original = err.config;
    const url = original?.url || "";
    const isAuthCall = /\/auth\/(login|register|refresh|logout)/.test(url);
    if (err.response?.status === 401 && !original._retried && !isAuthCall && accessToken) {
      original._retried = true;
      try {
        await refreshSession();
        return api(original);
      } catch {
        setAccessToken(null);
        window.dispatchEvent(new Event("medifast:logout"));
      }
    }
    return Promise.reject(err);
  }
);

export const errMsg = (err, fallback = "Something went wrong. Try again.") =>
  err?.response?.data?.message || (err?.code === "ERR_NETWORK" ? "Can't reach the server. Check that the backend is running." : fallback);

export default api;
