// Live updates through Pusher Channels. Vercel functions can't hold WebSocket
// connections, so a hosted service keeps them open and we just send it events.
//
// Without PUSHER_* keys everything here quietly does nothing and the app falls back to polling.
//
// Channels (all private, so the server decides who may listen):
//   private-user-{id}       notifications for one person
//   private-order-{id}      status and live location of one order
//   private-pharmacy-{id}   new orders and prescriptions for a pharmacy's staff
//   private-delivery        orders ready for pickup, for all delivery partners
import Pusher from "pusher";
import { config } from "../config.js";
import { query } from "../db.js";
import { logger } from "../logger.js";
import { forbidden, badRequest } from "../utils/httpError.js";

const pusher = config.pusher
  ? new Pusher({
      appId: config.pusher.appId, key: config.pusher.key, secret: config.pusher.secret, cluster: config.pusher.cluster,
      host: config.pusher.host, port: config.pusher.port, useTLS: config.pusher.useTLS
    })
  : null;

export const isEnabled = () => Boolean(pusher);

export const channels = {
  user: id => `private-user-${id}`,
  order: id => `private-order-${id}`,
  pharmacy: id => `private-pharmacy-${id}`,
  delivery: () => "private-delivery"
};

// Sends an event. Never throws: a live update failing must not break the request that caused it.
export async function publish(channelList, event, data) {
  if (!pusher) return;
  const list = [].concat(channelList).filter(Boolean);
  if (!list.length) return;
  try {
    await pusher.trigger(list, event, data);
  } catch (err) {
    logger.warn({ err: err.message, event }, "Pusher publish failed");
  }
}

// May this user listen on this channel?
async function canListen(user, channel) {
  let m;
  if ((m = channel.match(/^private-user-(\d+)$/))) return Number(m[1]) === user.id;
  if (channel === "private-delivery") return user.role === "DELIVERY" || user.role === "ADMIN";
  if ((m = channel.match(/^private-pharmacy-(\d+)$/))) {
    return user.role === "ADMIN" || (user.role === "PHARMACY" && Number(m[1]) === user.pharmacy_id);
  }
  if ((m = channel.match(/^private-order-(\d+)$/))) {
    if (user.role === "ADMIN") return true;
    const { rows } = await query("SELECT user_id,pharmacy_id,delivery_partner_id FROM orders WHERE order_id=$1", [m[1]]);
    const o = rows[0];
    if (!o) return false;
    return o.user_id === user.id
      || (user.role === "PHARMACY" && o.pharmacy_id === user.pharmacy_id)
      || (user.role === "DELIVERY" && o.delivery_partner_id === user.id);
  }
  return false;
}

// Called by pusher-js (through POST /api/realtime/auth) before it joins a private channel.
export async function authorize(user, socketId, channel) {
  if (!pusher) throw badRequest("Live updates are not configured");
  if (!socketId || !channel) throw badRequest("socket_id and channel_name are required");
  if (!(await canListen(user, channel))) throw forbidden("You can't listen to this channel");
  return pusher.authorizeChannel(socketId, channel);
}
