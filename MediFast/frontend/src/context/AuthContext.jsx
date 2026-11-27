import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import api, { setAccessToken, refreshSession } from "../api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // False until we know whether the visitor has a session, so protected pages don't
  // bounce a signed-in user to /login during the first split second after a reload.
  const [ready, setReady] = useState(false);

  const start = data => {
    setAccessToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const login = async (email, password) => start((await api.post("/auth/login", { email, password })).data);
  const register = async payload => start((await api.post("/auth/register", payload)).data);

  const logout = useCallback(async () => {
    setAccessToken(null);
    setUser(null);
    await api.post("/auth/logout").catch(() => {});
  }, []);

  const updateProfile = async patch => {
    const { data } = await api.patch("/auth/me", patch);
    setUser(data.user);
    return data.user;
  };

  const changePassword = async body => {
    const { data } = await api.post("/auth/me/password", body);
    setAccessToken(data.token);
    return data;
  };

  // On page load, restore the session from the httpOnly refresh cookie (if there is one).
  useEffect(() => {
    // Clean up tokens left by older versions of the app, which kept them in localStorage.
    try { localStorage.removeItem("medifast_token"); localStorage.removeItem("medifast_user"); } catch { /* ignore */ }
    refreshSession().then(d => setUser(d.user)).catch(() => setUser(null)).finally(() => setReady(true));
  }, []);

  // The API layer fires this when a session can't be refreshed any more.
  useEffect(() => {
    const onExpired = () => { setAccessToken(null); setUser(null); };
    window.addEventListener("medifast:logout", onExpired);
    return () => window.removeEventListener("medifast:logout", onExpired);
  }, []);

  return (
    <AuthContext.Provider value={{ user, ready, login, register, logout, updateProfile, changePassword }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
