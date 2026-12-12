import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/app.ts';
import { initServerMonitoring, reportCriticalError } from './server/services/monitoring.ts';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  initServerMonitoring();

  const app = createApp();
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const allowedHosts = ['.run.app', 'localhost', '127.0.0.1'];
    if (process.env.APP_URL) {
      try {
        allowedHosts.push(new URL(process.env.APP_URL).hostname);
      } catch {
        // Ignore invalid APP_URL
      }
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`adm 2027 server running on http://0.0.0.0:${PORT}`);
  });
}

process.on('unhandledRejection', (reason) => {
  void reportCriticalError(reason, 'unhandledRejection');
});

process.on('uncaughtException', (err) => {
  void reportCriticalError(err, 'uncaughtException');
});

startServer().catch((err) => {
  void reportCriticalError(err, 'startup');
  process.exit(1);
});
