import { config } from "../config.js";
import * as notifications from "../services/notification.service.js";
import * as realtime from "../services/realtime.service.js";

// Public settings the frontend needs at runtime. Only public values: never secrets.
export function publicConfig(req, res) {
  res.json({
    success: true,
    realtime: config.pusher
      ? {
          provider: "pusher", key: config.pusher.key, cluster: config.pusher.cluster,
          ...(config.pusher.wsHost && { wsHost: config.pusher.wsHost, wsPort: config.pusher.wsPort, forceTLS: config.pusher.useTLS })
        }
      : null,
    email: Boolean(config.email),
    payments: config.razorpay ? { provider: "razorpay", keyId: config.razorpay.keyId } : null,
    maps: { campus: config.maps.campus, maxDeliveryKm: config.maps.maxDeliveryKm }
  });
}

export async function listNotifications(req, res) {
  res.json({ success: true, ...(await notifications.list(req.user.id)) });
}

export async function readNotification(req, res) {
  await notifications.markRead(req.user.id, req.params.id);
  res.json({ success: true });
}

export async function readAllNotifications(req, res) {
  await notifications.markAllRead(req.user.id);
  res.json({ success: true });
}

// pusher-js posts socket_id and channel_name here before joining a private channel.
export async function realtimeAuth(req, res) {
  res.json(await realtime.authorize(req.user, req.body.socket_id, req.body.channel_name));
}
