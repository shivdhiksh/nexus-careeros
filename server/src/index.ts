import { createApp } from './app.js';

const { app, env } = createApp();

const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(
    `[NEXUS-API] Listening on http://0.0.0.0:${String(env.PORT)} (env=${env.NODE_ENV})`,
  );
});

function shutdown(signal: string): void {
  console.log(`[NEXUS-API] Received ${signal}, shutting down cleanly...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
