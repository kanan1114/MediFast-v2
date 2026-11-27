import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Navigation, Store, Home, Bike, PackageCheck, Phone, LocateFixed, LocateOff, Route } from "lucide-react";
import api, { errMsg } from "../api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../components/Toast";
import { StatusBadge } from "../components/StatusBadge";
import EmptyState from "../components/EmptyState";
import useInterval from "../hooks/useInterval";
import { useLive } from "../realtime";
import { directionsUrl, toPoint } from "../utils/geo";
import { rupees, timeAgo } from "../utils/format";

const LiveMap = lazy(() => import("../components/LiveMap"));

const ACTION = {
  ASSIGNED: ["PICKED_UP", "Picked up from pharmacy"],
  PICKED_UP: ["OUT_FOR_DELIVERY", "Start delivery"],
  OUT_FOR_DELIVERY: ["DELIVERED", "Mark delivered"]
};
const ACTIVE = ["ASSIGNED", "PICKED_UP", "OUT_FOR_DELIVERY"];
const SEND_EVERY_MS = 10000;

function RouteLine({ o }) {
  return (
    <div className="route">
      <div><Store size={16} /><span><b>{o.pharmacy_name}</b><small>{o.pharmacy_location}</small></span></div>
      <div className="route-line" />
      <div><Home size={16} /><span><b>{o.customer_name}</b><small>{o.address || o.hostel || "Campus"}</small></span></div>
    </div>
  );
}

// Shares the phone's GPS position for every active delivery, every 10 seconds.
// `paused` holds order ids being simulated, which then don't get real GPS updates.
function useShareLocation(orderIds, paused) {
  const [state, setState] = useState("off"); // off | asking | on | denied | unsupported
  const [last, setLast] = useState(null);
  const latest = useRef(null);
  const ids = orderIds.join(",");

  const send = useCallback(() => {
    const pos = latest.current;
    if (!pos) return;
    ids.split(",").filter(Boolean).map(Number).filter(id => !paused.current.has(id)).forEach(id =>
      api.post(`/delivery/orders/${id}/location`, pos).catch(() => {}));
  }, [ids, paused]);

  useEffect(() => {
    if (!ids) { setState("off"); return; }
    if (!navigator.geolocation) { setState("unsupported"); return; }
    setState(s => (s === "on" ? s : "asking"));
    const watch = navigator.geolocation.watchPosition(
      p => {
        const first = !latest.current;
        latest.current = { lat: p.coords.latitude, lng: p.coords.longitude };
        setLast(latest.current);
        setState("on");
        if (first) send();
      },
      err => setState(err.code === err.PERMISSION_DENIED ? "denied" : "unsupported"),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );
    // A position we already have goes out at once to newly accepted orders.
    if (latest.current) send();
    const timer = setInterval(send, SEND_EVERY_MS);
    return () => { navigator.geolocation.clearWatch(watch); clearInterval(timer); };
  }, [ids, send]);

  return { state, last, sendNow: send };
}

export default function DeliveryDashboard() {
  const { user } = useAuth();
  const isAdmin = user.role === "ADMIN";
  const toast = useToast();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const [sim, setSim] = useState({}); // orderId -> current simulated position
  const simulating = useRef(new Set());
  const simTimers = useRef({});

  const load = useCallback(() => {
    api.get("/delivery/orders").then(r => setData(r.data)).catch(err => {
      setData({ mine: [], available: [], upcoming: [] });
      toast.error(errMsg(err));
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(load, [load]);
  const live = useLive("private-delivery", (event, payload) => {
    if (event === "order" && payload.status === "ASSIGNED") toast.info(`Order #${payload.orderId} is ready for pickup`);
    load();
  });
  useInterval(load, live ? 60000 : 12000);

  const activeIds = isAdmin ? [] : (data?.mine || []).filter(o => ACTIVE.includes(o.status)).map(o => o.order_id);
  const gps = useShareLocation(activeIds, simulating);

  const stopSim = id => {
    clearInterval(simTimers.current[id]);
    delete simTimers.current[id];
    simulating.current.delete(id);
    setSim(s => { const n = { ...s }; delete n[id]; return n; });
  };
  useEffect(() => () => Object.keys(simTimers.current).forEach(id => clearInterval(simTimers.current[id])), []);

  // Demo mode: drive along the real road route from the pharmacy to the student, sending positions
  // exactly like a phone would. Useful for presentations, or when GPS isn't available.
  const simulate = async o => {
    const from = toPoint(o.pharmacy_lat, o.pharmacy_lng);
    const to = toPoint(o.delivery_lat, o.delivery_lng);
    if (!from || !to) return toast.error("This order has no delivery pin to drive to.");
    try {
      const { data: r } = await api.get("/maps/route", { params: { from: `${from.lat},${from.lng}`, to: `${to.lat},${to.lng}` } });
      const path = r.route.path;
      // Spread ~30 steps along the route, one every 2 seconds (about a minute in total).
      const steps = [];
      const total = 30;
      for (let i = 0; i <= total; i++) {
        const f = (i / total) * (path.length - 1);
        const a = path[Math.floor(f)], b = path[Math.min(path.length - 1, Math.floor(f) + 1)], t = f - Math.floor(f);
        steps.push({ lat: a[0] + (b[0] - a[0]) * t, lng: a[1] + (b[1] - a[1]) * t });
      }
      simulating.current.add(o.order_id);
      let i = 0;
      const tick = () => {
        const p = steps[i++];
        setSim(s => ({ ...s, [o.order_id]: p }));
        api.post(`/delivery/orders/${o.order_id}/location`, p).catch(() => stopSim(o.order_id));
        if (i >= steps.length) { stopSim(o.order_id); toast.success("Arrived at the delivery point"); }
      };
      tick();
      simTimers.current[o.order_id] = setInterval(tick, 2000);
    } catch (err) { toast.error(errMsg(err)); }
  };

  const run = async (id, fn, success) => {
    setBusy(id);
    try { await fn(); toast.success(success); }
    catch (err) { toast.error(errMsg(err)); }
    finally { setBusy(null); load(); }
  };
  const claim = id => run(id, () => api.post(`/delivery/orders/${id}/claim`), "Delivery accepted. Head to the pharmacy.");
  const advance = (id, status) => {
    if (status === "DELIVERED") stopSim(id);
    return run(id, async () => {
      await api.patch(`/orders/${id}/status`, { status });
      // Show the student where we are straight away, rather than at the next 10-second tick.
      if (status !== "DELIVERED") gps.sendNow();
    }, status === "DELIVERED" ? "Delivered. Nice work." : "Order updated");
  };

  if (data === null) {
    return <div className="container page"><div className="skeleton" style={{ height: 120, borderRadius: 14 }} /></div>;
  }
  const { mine, available, upcoming } = data;

  const gpsNote = {
    asking: [LocateFixed, "Turning on location sharing... allow location access if your browser asks."],
    on: [LocateFixed, `Sharing your live location with ${activeIds.length === 1 ? "the student" : `${activeIds.length} students`}.`],
    denied: [LocateOff, "Location access is blocked, so students can't see you on the map. Allow it in your browser settings, or use \"Simulate the ride\" for a demo."],
    unsupported: [LocateOff, "This device can't share its location. Use \"Simulate the ride\" for a demo."]
  }[gps.state];

  return (
    <div className="container page">
      <div className="page-head">
        <h1>Deliveries</h1>
        <p>Accept an order that's ready, pick it up, and bring it to the student. This page refreshes by itself. {live && <span className="live-pill">Live</span>}</p>
      </div>

      {gpsNote && activeIds.length > 0 && (
        <div className={`notice ${gps.state === "on" ? "notice-good" : "notice-warn"}`}>
          {React.createElement(gpsNote[0], { size: 18 })}<span>{gpsNote[1]}</span>
        </div>
      )}

      <h2>{isAdmin ? "Active deliveries" : "My deliveries"}</h2>
      {mine.length ? (
        <div className="stack">
          {mine.map(o => {
            const [to, label] = ACTION[o.status] || [];
            const dest = toPoint(o.delivery_lat, o.delivery_lng);
            const shop = toPoint(o.pharmacy_lat, o.pharmacy_lng);
            const onTheRoad = ["PICKED_UP", "OUT_FOR_DELIVERY"].includes(o.status);
            const me = sim[o.order_id] || (onTheRoad ? gps.last : null);
            return (
              <div className="work-card column" key={o.order_id}>
                <div className="work-card-top">
                  <div className="work-main">
                    <div className="row-between"><b>Order #{o.order_id}</b><StatusBadge status={o.status} /></div>
                    <RouteLine o={o} />
                    <small>
                      {o.payment_method === "ONLINE" ? "Paid online" : `Cash to collect ${rupees(o.amount)}`}, updated {timeAgo(o.updated_at)}
                      {isAdmin && o.delivery_partner_name && `, with ${o.delivery_partner_name}`}
                    </small>
                  </div>
                  <div className="work-side">
                    <div className="btn-row tight">
                      {o.status === "ASSIGNED" && shop && (
                        <a className="btn btn-quiet btn-sm" href={directionsUrl(shop.lat, shop.lng, "driving")} target="_blank" rel="noreferrer"><Navigation size={15} /> To pharmacy</a>
                      )}
                      {onTheRoad && dest && (
                        <a className="btn btn-quiet btn-sm" href={directionsUrl(dest.lat, dest.lng, "driving")} target="_blank" rel="noreferrer"><Navigation size={15} /> Navigate to student</a>
                      )}
                      {o.customer_phone && o.status !== "ASSIGNED" && (
                        <a className="btn btn-quiet btn-sm" href={`tel:${o.customer_phone}`}><Phone size={15} /> Call</a>
                      )}
                      {!isAdmin && onTheRoad && dest && (
                        sim[o.order_id]
                          ? <button className="btn btn-quiet btn-sm" onClick={() => stopSim(o.order_id)}>Stop simulation</button>
                          : <button className="btn btn-quiet btn-sm" onClick={() => simulate(o)}><Route size={15} /> Simulate the ride</button>
                      )}
                      {to && !isAdmin && (
                        <button className="btn btn-primary btn-sm" disabled={busy === o.order_id} onClick={() => advance(o.order_id, to)}>{label}</button>
                      )}
                    </div>
                  </div>
                </div>
                {onTheRoad && (shop || dest) && (
                  <Suspense fallback={<div className="map skeleton" style={{ height: 220 }} />}>
                    <LiveMap pharmacy={shop} destination={dest} rider={me} height={220} fitKey={o.status} label={`Map for order ${o.order_id}`} />
                  </Suspense>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState icon={Bike} title="No deliveries in progress">
          {isAdmin ? "No partner is carrying an order right now." : "Accept an order below to get started."}
        </EmptyState>
      )}

      <h2 className="h2-gap">Ready for pickup</h2>
      {available.length ? (
        <div className="stack">
          {available.map(o => (
            <div className="work-card" key={o.order_id}>
              <div className="work-main">
                <div className="row-between"><b>Order #{o.order_id}</b><StatusBadge status={o.status} /></div>
                <RouteLine o={o} />
                <small>{o.payment_method === "ONLINE" ? "Paid online" : `Cash to collect ${rupees(o.amount)}`}, ready {timeAgo(o.updated_at)}</small>
              </div>
              <div className="work-side">
                {!isAdmin && (
                  <button className="btn btn-primary btn-sm" disabled={busy === o.order_id} onClick={() => claim(o.order_id)}>
                    <PackageCheck size={15} /> Accept delivery
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icon={PackageCheck} title="Nothing waiting">Orders show up here as soon as a pharmacy marks them ready for pickup.</EmptyState>
      )}

      {upcoming.length > 0 && (
        <>
          <h2 className="h2-gap">Coming up</h2>
          <div className="stack">{upcoming.map(o => (
            <div className="work-card slim" key={o.order_id}><span>#{o.order_id}, {o.pharmacy_name} to {o.customer_name}</span><StatusBadge status={o.status} /></div>
          ))}</div>
        </>
      )}
    </div>
  );
}
