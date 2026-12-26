import { connectDatabase, disconnectDatabase } from '../config/db.js';
import {
  BallModel,
  ChatMessageModel,
  MatchModel,
  PredictionModel,
  UserModel,
} from '../models/index.js';

const syncAllIndexes = async (): Promise<void> => {
  await connectDatabase({ strict: true });

  const models = [
    { name: 'User', model: UserModel },
    { name: 'Match', model: MatchModel },
    { name: 'Ball', model: BallModel },
    { name: 'Prediction', model: PredictionModel },
    { name: 'ChatMessage', model: ChatMessageModel },
  ];

  for (const { name, model } of models) {
    const dropped = await model.syncIndexes();
    console.log(
      `[db] Synced indexes for ${name}${dropped.length > 0 ? ` (dropped: ${dropped.join(', ')})` : ''}`
    );
  }

  await disconnectDatabase();
  console.log('[db] Index synchronization complete.');
};

syncAllIndexes().catch(async (error) => {
  console.error('[db] Failed to sync indexes:', error);
  await disconnectDatabase();
  process.exit(1);
});
