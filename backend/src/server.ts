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

  const shutdown = (signal: string): void => {
    console.log(`[server] Received ${signal}. Shutting down gracefully...`);
    void closeSocketServer(io).finally(() => {
      httpServer.close(async () => {
        await stopAllSimulators();
        await disconnectDatabase();
        process.exit(0);
      });
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

startServer().catch((error) => {
  console.error('[server] Fatal startup error:', error);
  process.exit(1);
});
