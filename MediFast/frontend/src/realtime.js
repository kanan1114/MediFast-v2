// Live updates through Pusher, used only if the server has Pusher keys.
// Without them, pages keep refreshing on a timer (see useLive below).
import { useEffect, useRef, useState } from "react";
import api from "./api";

let clientPromise = null;
let configPromise = null;

// Public server settings (live updates, map centre, payments), fetched once.
export function getConfig() {
  configPromise ??= api.get("/config").then(r => r.data).catch(() => { configPromise = null; return {}; });
  return configPromise;
}

// Connects once, and only after we know Pusher is configured, so pusher-js
// isn't even downloaded when it isn't used.
function getClient() {
  clientPromise ??= getConfig()
    .then(async data => {
      if (!data.realtime) return null;
      const { default: Pusher } = await import("pusher-js");
      const { key, cluster, wsHost, wsPort, forceTLS } = data.realtime;
      return new Pusher(key, {
        cluster,
        // Only set for a self-hosted Pusher-compatible server such as Soketi.
        ...(wsHost && { wsHost, wsPort, wssPort: wsPort, forceTLS, enabledTransports: ["ws", "wss"], disableStats: true }),
        // Private channels: our API checks who may listen (POST /api/realtime/auth).
        // Going through `api` means the request carries the login token and refreshes it if needed.
        channelAuthorization: {
          customHandler: ({ socketId, channelName }, callback) => {
            api.post("/realtime/auth", new URLSearchParams({ socket_id: socketId, channel_name: channelName }))
              .then(res => callback(null, res.data))
              .catch(err => callback(err, null));
          }
        }
      });
    })
    .catch(() => null);
  return clientPromise;
}

export function disconnectRealtime() {
  clientPromise?.then(c => c?.disconnect());
  clientPromise = null;
}

const EVENTS = ["order", "notification", "prescription", "location", "payment"];

// Subscribes to a channel while the component is mounted.
// onEvent(eventName, data) runs for each event. Returns true once the subscription is live,
// so callers can poll less often (but still a little, as a safety net).
export function useLive(channelName, onEvent) {
  const [live, setLive] = useState(false);
  const handler = useRef(onEvent);
  useEffect(() => { handler.current = onEvent; }, [onEvent]);

  useEffect(() => {
    if (!channelName) return;
    let channel;
    let cancelled = false;
    setLive(false);
    getClient().then(client => {
      if (!client || cancelled) return;
      channel = client.subscribe(channelName);
      channel.bind("pusher:subscription_succeeded", () => !cancelled && setLive(true));
      channel.bind("pusher:subscription_error", () => !cancelled && setLive(false));
      EVENTS.forEach(e => channel.bind(e, data => handler.current?.(e, data)));
    });
    return () => {
      cancelled = true;
      if (channel) {
        channel.unbind_all();
        getClient().then(c => c?.unsubscribe(channelName));
      }
    };
  }, [channelName]);

  return live;
}
