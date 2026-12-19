import {
  CricketMatchState,
  CricketTeam,
  CricketTournament,
  ScoreboardVisualConfig
} from '../types/cricket';

export function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createMatchFromTeams(
  tournament: CricketTournament,
  teamA: CricketTeam,
  teamB: CricketTeam,
  options?: {
    tossWinnerId?: string;
    tossDecision?: 'bat' | 'bowl';
    matchStage?: string;
    maxOvers?: number;
    venue?: string;
  }
): CricketMatchState {
  const tossWinnerId = options?.tossWinnerId || teamA.id;
  const tossDecision = options?.tossDecision || 'bat';

  const battingTeam =
    (tossWinnerId === teamA.id && tossDecision === 'bat') ||
    (tossWinnerId === teamB.id && tossDecision === 'bowl')
      ? teamA
      : teamB;
  const bowlingTeam = battingTeam.id === teamA.id ? teamB : teamA;

  const strikerId = battingTeam.players[0]?.id || '';
  const nonStrikerId = battingTeam.players[1]?.id || battingTeam.players[0]?.id || '';
  const bowlerId =
    bowlingTeam.players.find((p) => p.role === 'BOWL')?.id ||
    bowlingTeam.players[bowlingTeam.players.length - 1]?.id ||
    bowlingTeam.players[0]?.id ||
    '';

  return {
    id: makeId('match'),
    tournamentId: tournament.id,
    tournamentName: tournament.name,
    matchStage: options?.matchStage || '',
    venue: options?.venue || tournament.venue,
    maxOvers: options?.maxOvers || tournament.oversPerInnings,
    teamAId: teamA.id,
    teamBId: teamB.id,
    tossWinnerId,
    tossDecision,
    inningsNumber: 1,
    targetRuns: 0,
    firstInningsSummary: '',
    matchStatusText: '1ST INNINGS',
    innings: {
      battingTeamId: battingTeam.id,
      bowlingTeamId: bowlingTeam.id,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      extras: { wides: 0, noBalls: 0, byes: 0 },
      strikerId,
      nonStrikerId,
      bowlerId,
      recentBalls: [],
      batterStats: {},
      bowlerStats: {},
      history: []
    }
  };
}

export function createDefaultVisualConfig(): ScoreboardVisualConfig {
  return {
    template: 'tv-strip',
    theme: 'broadcast-dark',
    position: 'bottom-center',
    customX: 0.04,
    customY: 0.82,
    scale: 1,
    opacity: 0.95,
    showScoreboard: true
  };
}
