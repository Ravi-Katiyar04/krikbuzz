import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import {
  BallModel,
  ChatMessageModel,
  MatchModel,
  PredictionModel,
  UserModel,
} from '../models/index.js';
import { DEMO_SQUADS } from '../simulation/outcomes.js';
import { computeMatchStateFromBalls } from '../simulation/scoring.js';

export const DEMO_MATCH_ID = 'demo';

export const demoUsersData = [
  {
    name: 'Aarav Sharma',
    email: 'aarav.demo@krikbuzz.live',
    handle: 'aarav_cric',
    role: 'fan' as const,
    stats: { totalPredictions: 12, correctPredictions: 8, points: 420 },
  },
  {
    name: 'Maya Patel',
    email: 'maya.demo@krikbuzz.live',
    handle: 'maya_cricket',
    role: 'admin' as const,
    stats: { totalPredictions: 5, correctPredictions: 4, points: 210 },
  },
];

export const demoMatchData = {
  matchId: DEMO_MATCH_ID,
  title: 'India vs Australia — 1st T20I (Demo)',
  series: 'Krikbuzz Demo Series 2026',
  format: 'T20' as const,
  status: 'live' as const,
  venue: {
    name: 'Wankhede Stadium',
    city: 'Mumbai',
    country: 'India',
  },
  startTime: new Date('2026-12-22T14:00:00.000Z'),
  toss: {
    winnerCode: 'IND',
    decision: 'bat' as const,
  },
  teams: {
    home: { name: 'India', shortName: 'IND', color: '#1d4ed8' },
    away: { name: 'Australia', shortName: 'AUS', color: '#eab308' },
  },
  currentInnings: 1,
  maxOvers: 20,
  score: {
    home: {
      runs: 23,
      wickets: 1,
      overs: '2.0',
      balls: 12,
      runRate: 11.5,
      extras: 0,
      extrasBreakdown: { wide: 0, noBall: 0, bye: 0, legBye: 0, penalty: 0 },
    },
    away: {
      runs: 0,
      wickets: 0,
      overs: '0.0',
      balls: 0,
      runRate: 0,
      extras: 0,
      extrasBreakdown: { wide: 0, noBall: 0, bye: 0, legBye: 0, penalty: 0 },
    },
  },
  lastBallSeq: 12,
  cycleStartSeq: 0,
  simulationState: {
    isRunning: false,
    intervalMs: 3000,
  },
  isDemo: true,
};

export const demoBallsData = [
  {
    seq: 1,
    innings: 1,
    over: 0,
    ballInOver: 1,
    striker: 'R. Sharma',
    nonStriker: 'S. Gill',
    bowler: 'M. Starc',
    runs: { batter: 0, extras: 0, total: 0 },
    extrasType: 'none' as const,
    isLegalDelivery: true,
    isWicket: false,
    commentary: 'Good length outside off, left alone watchfully to start the innings.',
    scoreAfter: { runs: 0, wickets: 0, overs: '0.1' },
  },
  {
    seq: 2,
    innings: 1,
    over: 0,
    ballInOver: 2,
    striker: 'R. Sharma',
    nonStriker: 'S. Gill',
    bowler: 'M. Starc',
    runs: { batter: 4, extras: 0, total: 4 },
    extrasType: 'none' as const,
    isLegalDelivery: true,
    isWicket: false,
    commentary: 'FOUR! Full on the pads and Sharma clips it crisply through mid-wicket.',
    scoreAfter: { runs: 4, wickets: 0, overs: '0.2' },
  },
  {
    seq: 3,
    innings: 1,
    over: 0,
    ballInOver: 3,
    striker: 'R. Sharma',
    nonStriker: 'S. Gill',
    bowler: 'M. Starc',
    runs: { batter: 1, extras: 0, total: 1 },
    extrasType: 'none' as const,
    isLegalDelivery: true,
    isWicket: false,
    commentary: 'Tucked away toward square leg for a quick single.',
    scoreAfter: { runs: 5, wickets: 0, overs: '0.3' },
  },
  {
    seq: 4,
    innings: 1,
    over: 0,
    ballInOver: 4,
    striker: 'S. Gill',
    nonStriker: 'R. Sharma',
    bowler: 'M. Starc',
    runs: { batter: 0, extras: 0, total: 0 },
    extrasType: 'none' as const,
    isLegalDelivery: true,
    isWicket: false,
    commentary: 'Sharp swing back in, solidly defended back to the bowler.',
    scoreAfter: { runs: 5, wickets: 0, overs: '0.4' },
  },
  {
    seq: 5,
    innings: 1,
    over: 0,
    ballInOver: 5,
    striker: 'S. Gill',
    nonStriker: 'R. Sharma',
    bowler: 'M. Starc',
    runs: { batter: 2, extras: 0, total: 2 },
    extrasType: 'none' as const,
    isLegalDelivery: true,
    isWicket: false,
    commentary: 'Driven through the covers, deep fielder cuts it off for two.',
    scoreAfter: { runs: 7, wickets: 0, overs: '0.5' },
  },
  {
    seq: 6,
    innings: 1,
    over: 0,
    ballInOver: 6,
    striker: 'S. Gill',
    nonStriker: 'R. Sharma',
    bowler: 'M. Starc',
    runs: { batter: 4, extras: 0, total: 4 },
    extrasType: 'none' as const,
    isLegalDelivery: true,
    isWicket: false,
    commentary: 'FOUR! Short and wide, Gill slashes it cleanly over backward point.',
    scoreAfter: { runs: 11, wickets: 0, overs: '1.0' },
  },
  {
    seq: 7,
    innings: 1,
    over: 1,
    ballInOver: 1,
    striker: 'R. Sharma',
    nonStriker: 'S. Gill',
    bowler: 'J. Hazlewood',
    runs: { batter: 1, extras: 0, total: 1 },
    extrasType: 'none' as const,
    isLegalDelivery: true,
    isWicket: false,
    commentary: 'Guided down to third man to rotate the strike.',
    scoreAfter: { runs: 12, wickets: 0, overs: '1.1' },
  },
  {
    seq: 8,
    innings: 1,
    over: 1,
    ballInOver: 2,
    striker: 'S. Gill',
    nonStriker: 'R. Sharma',
    bowler: 'J. Hazlewood',
    runs: { batter: 6, extras: 0, total: 6 },
    extrasType: 'none' as const,
    isLegalDelivery: true,
    isWicket: false,
    commentary: 'SIX! High and handsome straight back over the sight screen!',
    scoreAfter: { runs: 18, wickets: 0, overs: '1.2' },
  },
  {
    seq: 9,
    innings: 1,
    over: 1,
    ballInOver: 3,
    striker: 'S. Gill',
    nonStriker: 'R. Sharma',
    bowler: 'J. Hazlewood',
    runs: { batter: 0, extras: 0, total: 0 },
    extrasType: 'none' as const,
    isLegalDelivery: true,
    isWicket: false,
    commentary: 'Good comeback delivery on a hard length, tapped to mid-on.',
    scoreAfter: { runs: 18, wickets: 0, overs: '1.3' },
  },
  {
    seq: 10,
    innings: 1,
    over: 1,
    ballInOver: 4,
    striker: 'S. Gill',
    nonStriker: 'R. Sharma',
    bowler: 'J. Hazlewood',
    runs: { batter: 0, extras: 0, total: 0 },
    extrasType: 'none' as const,
    isLegalDelivery: true,
    isWicket: true,
    wicket: {
      kind: 'caught' as const,
      playerOut: 'S. Gill',
      fielder: 'J. Inglis',
    },
    commentary: 'WICKET! Extra bounce catches the shoulder of the bat, simple catch behind!',
    scoreAfter: { runs: 18, wickets: 1, overs: '1.4' },
  },
  {
    seq: 11,
    innings: 1,
    over: 1,
    ballInOver: 5,
    striker: 'V. Kohli',
    nonStriker: 'R. Sharma',
    bowler: 'J. Hazlewood',
    runs: { batter: 1, extras: 0, total: 1 },
    extrasType: 'none' as const,
    isLegalDelivery: true,
    isWicket: false,
    commentary: 'Kohli opens his account immediately with a neat dab to mid-wicket.',
    scoreAfter: { runs: 19, wickets: 1, overs: '1.5' },
  },
  {
    seq: 12,
    innings: 1,
    over: 1,
    ballInOver: 6,
    striker: 'R. Sharma',
    nonStriker: 'V. Kohli',
    bowler: 'J. Hazlewood',
    runs: { batter: 4, extras: 0, total: 4 },
    extrasType: 'none' as const,
    isLegalDelivery: true,
    isWicket: false,
    commentary: 'FOUR! Trademark pull shot races away to the deep square boundary.',
    scoreAfter: { runs: 23, wickets: 1, overs: '2.0' },
  },
];

export const seedDemoData = async (): Promise<{
  matchId: string;
  ballsSeeded: number;
  usersSeeded: number;
}> => {
  const users = await Promise.all(
    demoUsersData.map(async (user) => {
      const randomPassword = crypto.randomBytes(24).toString('hex');
      const passwordHash = await bcrypt.hash(randomPassword, 10);
      return UserModel.findOneAndUpdate(
        { email: user.email },
        { $setOnInsert: { ...user, passwordHash } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    })
  );

  const initialState = computeMatchStateFromBalls({
    balls: demoBallsData,
    squads: DEMO_SQUADS,
    maxOvers: demoMatchData.maxOvers,
  });

  const match = await MatchModel.findOneAndUpdate(
    { matchId: DEMO_MATCH_ID },
    {
      $setOnInsert: {
        ...demoMatchData,
        score: initialState.score,
        battingStats: initialState.battingStats,
        bowlingStats: initialState.bowlingStats,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const baseTimestamp = demoMatchData.startTime.getTime();
  for (const ball of demoBallsData) {
    await BallModel.updateOne(
      { matchId: DEMO_MATCH_ID, seq: ball.seq },
      {
        $setOnInsert: {
          ...ball,
          match: match._id,
          matchId: DEMO_MATCH_ID,
          timestamp: new Date(baseTimestamp + ball.seq * 45_000),
        },
      },
      { upsert: true }
    );
  }

  const primaryUser = users[0];
  const existingPredictions = await PredictionModel.countDocuments({ matchId: DEMO_MATCH_ID });
  if (existingPredictions === 0 && primaryUser) {
    await PredictionModel.create([
      {
        match: match._id,
        matchId: DEMO_MATCH_ID,
        user: primaryUser._id,
        marketType: 'match_winner',
        question: 'Who will win the match?',
        choice: 'IND',
        status: 'pending',
      },
    ]);
  }

  const existingChat = await ChatMessageModel.countDocuments({ matchId: DEMO_MATCH_ID });
  if (existingChat === 0 && primaryUser) {
    await ChatMessageModel.create([
      {
        match: match._id,
        matchId: DEMO_MATCH_ID,
        user: primaryUser._id,
        username: primaryUser.name,
        handle: primaryUser.handle,
        message: 'Great start from India in the powerplay!',
        moderationStatus: 'approved',
        moderationSource: 'fallback',
        isPinned: true,
      },
    ]);
  }

  return {
    matchId: match.matchId,
    ballsSeeded: demoBallsData.length,
    usersSeeded: users.length,
  };
};
