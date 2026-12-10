import { defineConfig } from 'vite';
import path from 'node:path';
// 与 server.mjs 共用的进度数据库中间件（同一套读写逻辑）。
import { createProgressMiddleware } from './progress-store.mjs';

// Public mount point shared by Nginx, generated assets, and the progress API.
export default defineConfig({
  // The public site is mounted under /xjdz; emitting an absolute base also
  // keeps assets correct when the server redirects /xjdz to /xjdz/.
  base: '/xjdz/',
  server: { port: 5173 },
  plugins: [
    {
      name: 'progress-db-api',
      configureServer(server) {
        server.middlewares.use(createProgressMiddleware(path.resolve('progress-db.json')));
      },
    },
  ],
});
