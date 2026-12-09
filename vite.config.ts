import { defineConfig } from 'vite';
import path from 'node:path';
// 与 server.mjs 共用的进度数据库中间件（同一套读写逻辑）。
import { createProgressMiddleware } from './progress-store.mjs';

// base: './' 让打包结果可以放在服务器的任意子目录下
export default defineConfig({
  base: './',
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
