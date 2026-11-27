import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import api from "../api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "./Toast";
import { useLive } from "../realtime";
import useInterval from "../hooks/useInterval";
import { timeAgo } from "../utils/format";

export default function NotificationBell() {
  const { user } = useAuth();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const navigate = useNavigate();
  const [data, setData] = useState({ notifications: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  const load = useCallback(() => {
    api.get("/notifications").then(r => setData(r.data)).catch(() => {});
  }, []);
  useEffect(load, [load, user?.user_id]);

  // New notifications arrive live; without live updates, check every 30 seconds.
  const live = useLive(user ? `private-user-${user.user_id}` : null, (event, payload) => {
    if (event !== "notification") return;
    toastRef.current.info(payload.title);
    load();
  });
  useInterval(load, live ? 120000 : 30000);

  // Close when clicking outside or pressing Escape.
  useEffect(() => {
    if (!open) return;
    const onClick = e => box.current && !box.current.contains(e.target) && setOpen(false);
    const onKey = e => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onClick); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const openItem = async n => {
    setOpen(false);
    if (!n.read_at) await api.post(`/notifications/${n.notification_id}/read`).catch(() => {});
    load();
    if (n.link) navigate(n.link);
  };
  const readAll = async () => { await api.post("/notifications/read-all").catch(() => {}); load(); };

  return (
    <div className="bell" ref={box}>
      <button className="icon-btn bell-btn" onClick={() => setOpen(o => !o)} aria-expanded={open}
        aria-label={data.unread ? `Notifications, ${data.unread} unread` : "Notifications"}>
        <Bell size={19} />{data.unread > 0 && <b>{data.unread > 9 ? "9+" : data.unread}</b>}
      </button>
      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <div className="bell-head">
            <strong>Notifications</strong>
            {data.unread > 0 && <button className="text-link" onClick={readAll}><CheckCheck size={15} /> Mark all read</button>}
          </div>
          {data.notifications.length ? (
            <ul>
              {data.notifications.map(n => (
                <li key={n.notification_id}>
                  <button className={n.read_at ? "" : "is-unread"} onClick={() => openItem(n)}>
                    <b>{n.title}</b>{n.body && <span>{n.body}</span>}<small>{timeAgo(n.created_at)}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="muted small bell-empty">Nothing yet. Updates about your orders show up here.</p>}
        </div>
      )}
    </div>
  );
}
