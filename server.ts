// server.ts
import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { store } from './server/store.ts';
import { staffAuth } from './server/auth.ts';
import { askAiWaiter } from './server/aiWaiter.ts';
import type { OrderStatus, WsEvent } from './src/shared/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_ORDER_STATUSES: ReadonlySet<string> = new Set([
  'received',
  'accepted',
  'cooking',
  'ready',
  'served',
]);

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  function broadcast(event: WsEvent): void {
    const serialized = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  wss.on('connection', (socket) => {
    const initEvent: WsEvent = {
      type: 'state:sync',
      payload: store.getSnapshot(),
    };
    socket.send(JSON.stringify(initEvent));

    socket.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as { type?: string };
        if (parsed.type === 'state:request') {
          const syncEvent: WsEvent = {
            type: 'state:sync',
            payload: store.getSnapshot(),
          };
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(syncEvent));
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    });
  });

  // Auth middleware for Staff & KDS mutations
  function requireStaffAuth(
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ): void {
    const session = staffAuth.verifyBearerToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ error: 'Staff sign-in required.' });
      return;
    }
    (req as express.Request & { staffSession?: typeof session }).staffSession = session;
    next();
  }

  // --- Public Read & Customer Endpoints ---

  app.get('/api/state', (_req, res) => {
    res.json(store.getSnapshot());
  });

  app.post('/api/orders', (req, res) => {
    const { tableNumber, items, isDrinkAddon } = req.body as {
      tableNumber?: unknown;
      items?: unknown;
      isDrinkAddon?: unknown;
    };

    const parsedTable = Number(tableNumber);
    if (!Number.isInteger(parsedTable) || parsedTable < 1 || parsedTable > 200) {
      res.status(400).json({ error: 'A valid table number is required.' });
      return;
    }
    if (!Array.isArray(items) || items.length === 0 || items.length > 30) {
      res.status(400).json({ error: 'Order must contain between 1 and 30 line items.' });
      return;
    }

    const result = store.createOrder(
      parsedTable,
      items as Array<{ dishId: string; quantity: number; notes?: string; serveCourse?: unknown }>,
      Boolean(isDrinkAddon),
    );
    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }

    broadcast({ type: 'order:created', payload: result });
    res.status(201).json(result);
  });

  app.post('/api/tables/:tableNumber/call', (req, res) => {
    const parsedTable = Number(req.params.tableNumber);
    if (!Number.isInteger(parsedTable) || parsedTable < 1) {
      res.status(400).json({ error: 'Invalid table number.' });
      return;
    }
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const result = store.callWaiter(parsedTable, reason);
    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }

    broadcast({ type: 'alert:created', payload: result });
    res.status(201).json(result);
  });

  app.post('/api/ai/waiter', async (req, res) => {
    const { question, tableNumber, history, lang } = req.body as {
      question?: unknown;
      tableNumber?: unknown;
      history?: unknown;
      lang?: unknown;
    };

    if (typeof question !== 'string' || question.trim().length < 2) {
      res.status(400).json({ error: 'Please type a question about our menu.' });
      return;
    }

    const parsedTable = Number(tableNumber);
    const safeTable = Number.isInteger(parsedTable) && parsedTable >= 1 ? parsedTable : 1;
    const safeHistory = Array.isArray(history) ? history : [];
    const safeLang = lang === 'fr' ? 'fr' : 'en';

    const result = await askAiWaiter(question, safeTable, safeHistory, safeLang);
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ reply: result.reply });
  });

  // --- Staff Authentication Endpoints ---

  app.get('/api/staff/auth-status', (_req, res) => {
    res.json(staffAuth.getAuthStatus());
  });

  app.post('/api/staff/claim', (req, res) => {
    const { passcode, staffName } = req.body as { passcode?: unknown; staffName?: unknown };
    if (typeof passcode !== 'string') {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }
    const result = staffAuth.claimInitialPasscode(
      passcode,
      typeof staffName === 'string' ? staffName : 'Floor Manager',
    );
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json(result);
  });

  app.post('/api/staff/login', (req, res) => {
    const { passcode, staffName, role } = req.body as {
      passcode?: unknown;
      staffName?: unknown;
      role?: unknown;
    };
    if (typeof passcode !== 'string') {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }
    const safeRole = role === 'Manager' ? 'Manager' : 'Waiter';
    const result = staffAuth.login(
      passcode,
      typeof staffName === 'string' ? staffName : '',
      safeRole,
    );
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/staff/logout', (req, res) => {
    staffAuth.logout(req.headers.authorization);
    res.json({ ok: true });
  });

  app.get('/api/staff/me', requireStaffAuth, (req, res) => {
    const staffSession = (req as express.Request & { staffSession?: unknown }).staffSession;
    res.json({ session: staffSession });
  });

  // --- Protected Staff & Kitchen Display Endpoints ---

  app.patch('/api/orders/:orderId/status', requireStaffAuth, (req, res) => {
    const orderId = String(req.params.orderId || '');
    const nextStatus = req.body?.status;
    const isRush = typeof req.body?.isRush === 'boolean' ? req.body.isRush : undefined;

    if (typeof nextStatus !== 'string' || !VALID_ORDER_STATUSES.has(nextStatus)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }

    const result = store.updateOrderStatus(orderId, nextStatus as OrderStatus, isRush);
    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }

    broadcast({ type: 'order:updated', payload: result });
    res.json(result);
  });

  app.patch('/api/orders/:orderId/rush', requireStaffAuth, (req, res) => {
    const orderId = String(req.params.orderId || '');
    if (typeof req.body?.isRush !== 'boolean') {
      res.status(400).json({ error: 'A boolean isRush flag is required.' });
      return;
    }

    const result = store.setOrderRush(orderId, req.body.isRush);
    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }

    broadcast({ type: 'order:updated', payload: result });
    res.json(result);
  });

  app.post('/api/tables/transfer', requireStaffAuth, (req, res) => {
    const fromTableNumber = Number(req.body?.fromTableNumber);
    const toTableNumber = Number(req.body?.toTableNumber);

    if (
      !Number.isInteger(fromTableNumber) ||
      !Number.isInteger(toTableNumber) ||
      fromTableNumber < 1 ||
      toTableNumber < 1
    ) {
      res.status(400).json({ error: 'Valid source and destination table numbers are required.' });
      return;
    }

    const result = store.transferTable(fromTableNumber, toTableNumber);
    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }

    broadcast({ type: 'state:sync', payload: store.getSnapshot() });
    res.json(result);
  });

  app.post('/api/alerts/:alertId/dismiss', requireStaffAuth, (req, res) => {
    const alertId = String(req.params.alertId || '');
    const result = store.dismissAlert(alertId);
    if ('error' in result) {
      res.status(404).json({ error: result.error });
      return;
    }

    broadcast({ type: 'alert:dismissed', payload: result });
    res.json(result);
  });

  app.post('/api/tables', requireStaffAuth, (req, res) => {
    const seats = Number(req.body?.seats ?? 4);
    const table = store.createTable(seats);
    broadcast({ type: 'table:created', payload: table });
    res.status(201).json({ table });
  });

  app.post('/api/tables/:tableNumber/state', requireStaffAuth, (req, res) => {
    const parsedTable = Number(req.params.tableNumber);
    const isOpen = Boolean(req.body?.isOpen);
    if (!Number.isInteger(parsedTable) || parsedTable < 1) {
      res.status(400).json({ error: 'Invalid table number.' });
      return;
    }

    const updated = store.setTableOpenState(parsedTable, isOpen);
    if (!updated) {
      res.status(404).json({ error: 'Table not found.' });
      return;
    }

    // Broadcast full sync when closing so cleared orders & alerts reconcile cleanly everywhere
    broadcast({ type: 'state:sync', payload: store.getSnapshot() });
    res.json({ table: updated });
  });

  app.patch('/api/specials/:dishId/stock', requireStaffAuth, (req, res) => {
    const dishId = String(req.params.dishId || '').trim();
    const remaining = Number(req.body?.remaining);

    if (!dishId || !Number.isInteger(remaining) || remaining < 0 || remaining > 50) {
      res.status(400).json({ error: 'A valid special dish and portion count (0–50) are required.' });
      return;
    }

    const result = store.updateSpecialStock(dishId, remaining);
    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }

    broadcast({ type: 'stock:updated', payload: result });
    res.json(result);
  });

  // --- Frontend Serving (Vite Dev Middleware or Production Static) ---
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use('/src/assets', express.static(path.resolve(distDir, 'src/assets')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`TableTap server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TableTap server:', err);
  process.exit(1);
});
