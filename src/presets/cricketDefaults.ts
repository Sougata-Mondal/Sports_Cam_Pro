import {
  CricketMatchState,
  CricketPlayer,
  CricketTeam,
  CricketTemplate,
  CricketTournament,
  ScoreboardTheme,
  ScoreboardVisualConfig,
  WicketType
} from '../types/cricket';

export const HUD_THEME_OPTIONS: {
  id: ScoreboardTheme;
  label: string;
  accentColor: string;
  bgPreview: string;
}[] = [
  {
    id: 'broadcast-dark',
    label: 'Royal Sapphire HUD (Default)',
    accentColor: '#06b6d4',
    bgPreview: '#081b3d'
  },
  {
    id: 'flame-chevron',
    label: 'Flame Chevron HUD',
    accentColor: '#f97316',
    bgPreview: '#1c0a04'
  }
];

export const HUD_TEMPLATE_OPTIONS: { id: CricketTemplate; label: string }[] = [
  { id: 'tv-strip', label: 'TV Broadcast Strip' },
  { id: 'corner-bug', label: 'Compact Corner Bug' },
  { id: 'top-bar', label: 'Top Match Strip' }
];

export function makeId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getPlayingPlayersForTeam(
  match: CricketMatchState | null,
  team: CricketTeam
): CricketPlayer[] {
  if (!match) return team.players;
  const ids =
    team.id === match.teamAId
      ? match.playingTeamAIds
      : team.id === match.teamBId
      ? match.playingTeamBIds
      : undefined;
  if (!ids || ids.length === 0) return team.players;
  const idSet = new Set(ids);
  const filtered = team.players.filter((p) => idSet.has(p.id));
  return filtered.length > 0 ? filtered : team.players;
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
    playingTeamAIds?: string[];
    playingTeamBIds?: string[];
  }
): CricketMatchState {
  const tossWinnerId = options?.tossWinnerId ?? '';
  const tossDecision = options?.tossDecision || 'bat';

  const battingTeam =
    !tossWinnerId ||
    (tossWinnerId === teamA.id && tossDecision === 'bat') ||
    (tossWinnerId === teamB.id && tossDecision === 'bowl')
      ? teamA
      : teamB;
  const bowlingTeam = battingTeam.id === teamA.id ? teamB : teamA;

  const limit = tournament.playersPerTeam || 11;
  const defaultIdsA = (teamA.lastPlayingIds?.length
    ? teamA.lastPlayingIds
    : teamA.players.slice(0, limit).map((p) => p.id)
  ).filter((id) => teamA.players.some((p) => p.id === id));
  const defaultIdsB = (teamB.lastPlayingIds?.length
    ? teamB.lastPlayingIds
    : teamB.players.slice(0, limit).map((p) => p.id)
  ).filter((id) => teamB.players.some((p) => p.id === id));

  const playingTeamAIds = options?.playingTeamAIds?.length
    ? options.playingTeamAIds
    : defaultIdsA;
  const playingTeamBIds = options?.playingTeamBIds?.length
    ? options.playingTeamBIds
    : defaultIdsB;

  const batIds = new Set(battingTeam.id === teamA.id ? playingTeamAIds : playingTeamBIds);
  const bowlIds = new Set(bowlingTeam.id === teamA.id ? playingTeamAIds : playingTeamBIds);
  const activeBatters = battingTeam.players.filter((p) => batIds.size === 0 || batIds.has(p.id));
  const activeBowlers = bowlingTeam.players.filter((p) => bowlIds.size === 0 || bowlIds.has(p.id));

  const strikerId = activeBatters[0]?.id || battingTeam.players[0]?.id || '';
  const nonStrikerId =
    activeBatters[1]?.id || activeBatters[0]?.id || battingTeam.players[0]?.id || '';
  const bowlerId =
    activeBowlers.find((p) => p.role === 'BOWL')?.id ||
    activeBowlers[activeBowlers.length - 1]?.id ||
    activeBowlers[0]?.id ||
    bowlingTeam.players[0]?.id ||
    '';

  const maxWickets = Math.max(1, (tournament.playersPerTeam || 11) - 1);

  return {
    id: makeId('match'),
    tournamentId: tournament.id,
    tournamentName: tournament.name,
    matchStage: options?.matchStage || '',
    venue: options?.venue || tournament.venue,
    maxOvers: options?.maxOvers ?? tournament.oversPerInnings,
    maxWickets,
    teamAId: teamA.id,
    teamBId: teamB.id,
    playingTeamAIds,
    playingTeamBIds,
    tossWinnerId,
    tossDecision,
    phase: 'pre-match',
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


export function isFirstInningsFinished(match: CricketMatchState | null): boolean {
  if (!match || match.inningsNumber !== 1) return false;
  const maxWkts = match.maxWickets || 10;
  const allOut = match.innings.wickets >= maxWkts;
  const oversDone = match.maxOvers > 0 && match.innings.legalBalls >= match.maxOvers * 6;
  return allOut || oversDone;
}

export function evaluateSecondInningsResult(params: {
  inningsNumber: 1 | 2;
  targetRuns: number;
  maxOvers: number;
  maxWickets: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  batTeam: CricketTeam;
  bowlTeam: CricketTeam;
  superOverCount?: number;
}): { finished: boolean; winnerTeamId?: string; resultText: string } | null {
  const {
    inningsNumber,
    targetRuns,
    maxOvers,
    maxWickets,
    runs,
    wickets,
    legalBalls,
    batTeam,
    bowlTeam,
    superOverCount
  } = params;

  if (inningsNumber !== 2 || targetRuns <= 0) return null;

  const isSuper = Boolean(superOverCount && superOverCount > 0);
  const firstRuns = targetRuns - 1;
  if (runs >= targetRuns) {
    const wktsLeft = Math.max(1, maxWickets + 1 - wickets);
    return {
      finished: true,
      winnerTeamId: batTeam.id,
      resultText: isSuper
        ? `${batTeam.name} won Super Over by ${wktsLeft} ${wktsLeft === 1 ? 'wicket' : 'wickets'}`
        : `${batTeam.name} won by ${wktsLeft} ${wktsLeft === 1 ? 'wicket' : 'wickets'}`
    };
  }

  const allOut = wickets >= maxWickets;
  const oversDone = maxOvers > 0 && legalBalls >= maxOvers * 6;
  if (allOut || oversDone) {
    if (runs < firstRuns) {
      const margin = firstRuns - runs;
      return {
        finished: true,
        winnerTeamId: bowlTeam.id,
        resultText: isSuper
          ? `${bowlTeam.name} won Super Over by ${margin} ${margin === 1 ? 'run' : 'runs'}`
          : `${bowlTeam.name} won by ${margin} ${margin === 1 ? 'run' : 'runs'}`
      };
    }
    return {
      finished: true,
      winnerTeamId: undefined,
      resultText: isSuper ? 'Super Over Tied' : 'Match Tied'
    };
  }

  return null;
}

export function getEliminatedTeamIds(tournament: CricketTournament | null): Set<string> {
  const eliminated = new Set<string>(tournament?.eliminatedTeamIds || []);
  if (!tournament || tournament.structure !== 'knockout') {
    return eliminated;
  }
  for (const m of tournament.matches || []) {
    if (m.winnerTeamId) {
      if (m.winnerTeamId === m.teamAId) eliminated.add(m.teamBId);
      else if (m.winnerTeamId === m.teamBId) eliminated.add(m.teamAId);
    }
  }
  return eliminated;
}

export const WICKET_TYPE_OPTIONS: { id: WicketType; label: string; needsFielder?: boolean }[] = [
  { id: 'bowled', label: 'Bowled' },
  { id: 'caught', label: 'Caught', needsFielder: true },
  { id: 'lbw', label: 'LBW' },
  { id: 'run-out', label: 'Run Out', needsFielder: true },
  { id: 'stumped', label: 'Stumped', needsFielder: true },
  { id: 'hit-wicket', label: 'Hit Wicket' },
  { id: 'retired-out', label: 'Retired Out' }
];

export function formatWicketDismissal(params: {
  wicketType: WicketType;
  bowlerName: string;
  fielderName?: string;
}): { dismissalText: string; typeLabel: string; bowlerGetsWicket: boolean } {
  const { wicketType, bowlerName, fielderName } = params;
  const f = fielderName?.trim() || '';
  switch (wicketType) {
    case 'bowled':
      return {
        typeLabel: 'Bowled',
        dismissalText: `b ${bowlerName}`,
        bowlerGetsWicket: true
      };
    case 'caught':
      return {
        typeLabel: 'Caught',
        dismissalText: f ? `c ${f} b ${bowlerName}` : `c & b ${bowlerName}`,
        bowlerGetsWicket: true
      };
    case 'lbw':
      return {
        typeLabel: 'LBW',
        dismissalText: `lbw b ${bowlerName}`,
        bowlerGetsWicket: true
      };
    case 'run-out':
      return {
        typeLabel: 'Run Out',
        dismissalText: f ? `run out (${f})` : 'run out',
        bowlerGetsWicket: false
      };
    case 'stumped':
      return {
        typeLabel: 'Stumped',
        dismissalText: f ? `st ${f} b ${bowlerName}` : `st b ${bowlerName}`,
        bowlerGetsWicket: true
      };
    case 'hit-wicket':
      return {
        typeLabel: 'Hit Wicket',
        dismissalText: `hit wicket b ${bowlerName}`,
        bowlerGetsWicket: true
      };
    case 'retired-out':
      return {
        typeLabel: 'Retired Out',
        dismissalText: 'retired out',
        bowlerGetsWicket: false
      };
  }
}
