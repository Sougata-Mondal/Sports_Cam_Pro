export type PlayerRole = 'BAT' | 'BOWL' | 'AR' | 'WK';

export interface CricketPlayer {
  id: string;
  name: string;
  role: PlayerRole;
  isCaptain?: boolean;
  isKeeper?: boolean;
}

export interface CricketTeam {
  id: string;
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  logoDataUrl?: string;
  players: CricketPlayer[];
  lastPlayingIds?: string[];
}

export type CricketFormat = 'T10' | 'T20' | 'ODI' | 'CUSTOM';
export type TournamentStructure = 'friendly' | 'league' | 'knockout';
export type RoundRobinCount = 1 | 2;

export interface InningsSnapshot {
  battingTeamId: string;
  bowlingTeamId: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  batterStats: Record<string, BatterStats>;
  bowlerStats: Record<string, BowlerStats>;
}

export interface TournamentMatchRecord {
  id: string;
  tournamentId: string;
  matchStage: string;
  venue: string;
  maxOvers: number;
  teamAId: string;
  teamBId: string;
  teamAName: string;
  teamBName: string;
  teamAShort: string;
  teamBShort: string;
  innings1?: InningsSnapshot;
  innings2?: InningsSnapshot;
  winnerTeamId?: string;
  resultText: string;
  completedAt: string;
}

export interface CricketTournament {
  id: string;
  name: string;
  format: CricketFormat;
  structure?: TournamentStructure;
  roundRobinCount?: RoundRobinCount;
  maxTeams?: number;
  playersPerTeam?: number;
  eliminatedTeamIds?: string[];
  oversPerInnings: number;
  venue: string;
  logoDataUrl?: string;
  hudTheme?: ScoreboardTheme;
  hudTemplate?: CricketTemplate;
  teams: CricketTeam[];
  matches?: TournamentMatchRecord[];
  createdAt: string;
}

export interface BatterStats {
  playerId: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  dismissalText?: string;
}

export interface BowlerStats {
  playerId: string;
  balls: number; // legal balls bowled
  runs: number;
  wickets: number;
  maidens: number;
}

export type WicketType =
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'run-out'
  | 'stumped'
  | 'hit-wicket'
  | 'retired-out';

export interface BallEvent {
  label: string; // '0', '1', '4', '6', 'WD', 'NB', 'W'
  runsToTeam: number;
  runsToBatter: number;
  runsToBowler: number;
  isLegalBall: boolean;
  isWicket: boolean;
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  wasFour: boolean;
  wasSix: boolean;
  extraWides?: number;
  extraNoBalls?: number;
  extraByes?: number;
  outPlayerId?: string;
  wicketType?: WicketType;
  dismissalText?: string;
  creditedBowlerWicket?: boolean;
}

export interface InningsState {
  battingTeamId: string;
  bowlingTeamId: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
  };
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  recentBalls: string[];
  batterStats: Record<string, BatterStats>;
  bowlerStats: Record<string, BowlerStats>;
  history: BallEvent[];
}

export type CricketTemplate = 'tv-strip' | 'corner-bug' | 'top-bar';
export type ScoreboardTheme = 'broadcast-dark' | 'flame-chevron';
export type ScoreboardPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'custom';

export type MatchPhase = 'pre-match' | 'live';

export interface CricketMatchState {
  id: string;
  tournamentId: string;
  tournamentName: string;
  matchStage: string; // e.g. "LEAGUE MATCH 1", "SEMI FINAL", "FINAL"
  venue: string;
  maxOvers: number;
  maxWickets?: number;
  teamAId: string;
  teamBId: string;
  playingTeamAIds?: string[];
  playingTeamBIds?: string[];
  tossWinnerId: string;
  tossDecision: 'bat' | 'bowl';
  phase?: MatchPhase;
  inningsNumber: 1 | 2;
  targetRuns: number; // 0 in 1st innings, 1st innings runs + 1 in 2nd innings
  firstInningsSummary: string; // e.g. "DHW 168/5 (20.0)"
  firstInnings?: InningsSnapshot;
  innings: InningsState;
  matchStatusText: string; // e.g. "1ST INNINGS" or "2ND INNINGS • CHASE" or "MATCH COMPLETE"
  resultWinnerId?: string;
  resultMessage?: string;
  superOverCount?: number;
  mainMatchMaxOvers?: number;
  mainMatchInnings1?: InningsSnapshot;
  mainMatchInnings2?: InningsSnapshot;
}

export interface ScoreboardVisualConfig {
  template: CricketTemplate;
  theme: ScoreboardTheme;
  position: ScoreboardPosition;
  customX: number;
  customY: number;
  scale: number;
  opacity: number;
  showScoreboard: boolean;
}

export interface OverlayConfig {
  showLiveBadge: boolean;
  liveBadgeText: string;
  showViewerCount: boolean;
  showTicker: boolean;
  tickerText: string;
  showLowerThird: boolean;
  lowerThirdTitle: string;
  lowerThirdSubtitle: string;
  watermarkText: string;
  watermarkDataUrl?: string;
  rightCornerLogoDataUrl?: string;
  leftCornerLogoDataUrl?: string;
  hudMode?: 'auto' | 'break';
  breakHeading?: string;
  breakSubheading?: string;
  previewMatchup?: {
    teamA: CricketTeam;
    teamB: CricketTeam;
    tournamentName: string;
    matchStage: string;
    maxOvers: number;
    venue?: string;
    resultText?: string;
  } | null;
  showSquadCard: 'none' | 'teamA' | 'teamB' | 'matchSummary';
  activeBanner: {
    id: number;
    text: string;
    subtext: string;
    accentColor: string;
    startedAt: number;
    expiresAt: number;
    variant?: 'scorecard-swipe' | 'top';
  } | null;
}

export interface CameraSettings {
  deviceId: string;
  audioDeviceId: string;
  facingMode: 'environment' | 'user';
  resolution: '1920x1080' | '1280x720' | '3840x2160';
  fps: 30 | 60;
  mirror: boolean;
  zoom: number;
  panX: number;
  panY: number;
  brightness: number;
  contrast: number;
  micEnabled: boolean;
  micGain: number;
  sourceMode: 'camera' | 'demo' | 'video-file' | 'screen';
}

export interface RecordedClip {
  id: string;
  name: string;
  url: string;
  blob: Blob;
  sizeBytes: number;
  durationSec: number;
  createdAt: string;
  mimeType: string;
}

export interface BroadcastState {
  isLiveWebRTC: boolean;
  roomId: string;
  viewerCount: number;
  isStreamingRtmp: boolean;
  rtmpUrl: string;
  rtmpStatus: 'idle' | 'connecting' | 'streaming' | 'error';
  rtmpError?: string;
  ffmpegAvailable: boolean;
}
