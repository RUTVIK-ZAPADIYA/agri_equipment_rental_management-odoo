import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { cookieName } from '../../middleware/security.js';
import { Notification, User } from '../../models/index.js';
import { available } from './settings.js';
const clients = new Map();
const perPerson = 5;
let source;
const write = (res, event, data) =>
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
const drop = (user, res) => {
  res.end();
  const own = clients.get(user);
  own?.delete(res);
  if (!own?.size) clients.delete(user);
};
/** Browsers reconnect on their own and then reload what they missed. */
export async function closeStreams() {
  for (const [user, own] of clients)
    for (const res of [...own]) drop(user, res);
  const old = source;
  source = undefined;
  await old?.close().catch(() => {});
}
/** One watch per server process, however many people are connected. */
function listen() {
  if (source) return;
  const watch = Notification.watch([{ $match: { operationType: 'insert' } }]);
  source = watch;
  watch.on('change', ({ fullDocument: n }) => {
    for (const res of clients.get(String(n.user)) || [])
      write(res, 'notification', {
        _id: n._id,
        title: n.title,
        message: n.message,
        event: n.event,
        path: n.path,
        createdAt: n.createdAt,
      });
  });
  watch.on('error', (error) => {
    console.error('Live notifications stopped:', error.message);
    if (source === watch) closeStreams();
  });
}
async function valid(req) {
  try {
    const claims = jwt.verify(req.cookies[cookieName], env.JWT_SECRET);
    return await User.exists({
      _id: req.user._id,
      active: true,
      deletedAt: null,
      tokenVersion: claims.version,
    });
  } catch {
    return false;
  }
}
/** Server-sent events with the signed-in person's own notifications only. */
export function stream(req, res) {
  // Without change streams the browser keeps checking at intervals.
  if (!available()) return res.status(204).end();
  const user = req.user.id;
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  const own = clients.get(user) || new Set();
  clients.set(user, own);
  own.add(res);
  if (own.size > perPerson) drop(user, [...own][0]);
  listen();
  write(res, 'ready', {});
  // Signing out, deactivation and expiry end the stream as well.
  const beat = setInterval(async () => {
    if (await valid(req)) res.write(': still here\n\n');
    else drop(user, res);
  }, 25000);
  beat.unref();
  res.on('close', () => {
    clearInterval(beat);
    drop(user, res);
  });
}
