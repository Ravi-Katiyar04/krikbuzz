import http from 'node:http';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { DEMO_MATCH_ID, seedDemoData } from './scripts/seedData.js';
import {
  reconcileMatchScoreboard,
  startSimulation,
  stopAllSimulators,
} from './services/simulation.service.js';
import { closeSocketServer, initializeSocketServer } from './sockets/index.js';

const startServer = async (): Promise<void> => {
  const app = createApp();
  const httpServer = http.createServer(app);
  const io = initializeSocketServer(httpServer);

  const dbConnected = await connectDatabase();
  if (dbConnected) {
    if (env.mongodbAutoSeed || env.simulatorAutoStart) {
      try {
        const summary = await seedDemoData();
        console.log(
          `[seed] Ensured demo match "${summary.matchId}" exists (${summary.ballsSeeded} seed balls)`
        );
        await reconcileMatchScoreboard(DEMO_MATCH_ID);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`[seed] Demo match bootstrap warning: ${message}`);
      }
    }

    if (env.simulatorAutoStart) {
      try {
        await startSimulation(DEMO_MATCH_ID, { intervalMs: env.simulatorIntervalMs });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.warn(`[sim] Auto-start skipped due to error: ${message}`);
      }
    }
  }

  httpServer.listen(env.port, () => {
    console.log(
      `[server] Krikbuzz Live backend running in ${env.nodeEnv} mode at http://localhost:${env.port}`
    );
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`[server] Received ${signal}. Shutting down gracefully...`);

    const forceExitTimer = setTimeout(() => {
      console.error('[server] Forced exit after shutdown timeout');
      process.exit(1);
    }, 10_000);
    forceExitTimer.unref();

    try {
      await stopAllSimulators();
      await closeSocketServer(io);
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
      await disconnectDatabase();
      clearTimeout(forceExitTimer);
      process.exit(0);
    } catch (error) {
      console.error('[server] Error during graceful shutdown:', error);
      clearTimeout(forceExitTimer);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    console.error('[server] Unhandled promise rejection:', reason);
  });
  process.on('uncaughtException', (error) => {
    console.error('[server] Uncaught exception:', error);
    void shutdown('uncaughtException');
  });
};

startServer().catch((error) => {
  console.error('[server] Fatal startup error:', error);
  process.exit(1);
});
