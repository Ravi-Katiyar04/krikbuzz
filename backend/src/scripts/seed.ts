import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { seedDemoData } from './seedData.js';

const runSeed = async (): Promise<void> => {
  try {
    await connectDatabase({ strict: true });
    const summary = await seedDemoData();
    console.log(
      `[seed] Completed idempotent seed: match="${summary.matchId}", balls=${summary.ballsSeeded}, users=${summary.usersSeeded}`
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[seed] Failed to seed database: ${message}`);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
};

void runSeed();
