import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Camera,
  Circle,
  Database,
  Download,
  Keyboard,
  LogOut,
  Maximize2,
  Mic,
  MicOff,
  Palette,
  Radio,
  RefreshCw,
  Shield,
  Sliders,
  Smartphone,
  Square,
  Trophy,
  Video
} from 'lucide-react';
import {
  createDefaultVisualConfig,
  createMatchFromTeams,
  evaluateSecondInningsResult,
  formatWicketDismissal,
  getPlayingPlayersForTeam,
  isFirstInningsFinished
} from './presets/cricketDefaults';
import {
  CricketMatchState,
  CricketTournament,
  InningsSnapshot,
  OverlayConfig,
  ScoreboardVisualConfig,
  TournamentMatchRecord
} from './types/cricket';
import { useCameraRecorder } from './hooks/useCameraRecorder';
import { useLiveBroadcast } from './hooks/useLiveBroadcast';
import { formatClock, formatOvers } from './utils/canvasScoreboard';
import { TournamentManagerPanel } from './components/TournamentManagerPanel';
import { CricketScoringPanel } from './components/CricketScoringPanel';
import { ScoreboardDesignPanel } from './components/ScoreboardDesignPanel';
import { OverlaysAndBroadcastPanel } from './components/OverlaysAndBroadcastPanel';
import { CameraAndClipsPanel } from './components/CameraAndClipsPanel';
import { MyTournamentsSection } from './components/MyTournamentsSection';
import { LoginPage } from './components/LoginPage';
import { RemoteScorerPage } from './components/RemoteScorerPage';
import { ViewerPage } from './components/ViewerPage';
import { WicketConfirmPayload, WicketTypeModal } from './components/WicketTypeModal';
import { SyncedStudioPayload, useStudioSync } from './hooks/useStudioSync';
import { usePwaInstall } from './hooks/usePwaInstall';

type StudioTab = 'tournament' | 'scoring' | 'design' | 'live' | 'camera';
type AppView = 'studio' | 'my-tournaments';

const STORAGE_TOURNAMENTS = 'cricket_cam_tournaments_v2';
const STORAGE_ACTIVE_TOUR = 'cricket_cam_active_tour_v2';
const STORAGE_MATCH = 'cricket_cam_active_match_v2';
const STORAGE_VISUAL = 'cricket_cam_visual_v2';
const STORAGE_LOGOS = 'cricket_cam_logos_v1';

function loadInitialLogos(): { rightCornerLogoDataUrl: string; leftCornerLogoDataUrl: string } {
  try {
    const raw = localStorage.getItem(STORAGE_LOGOS);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        rightCornerLogoDataUrl?: string;
        leftCornerLogoDataUrl?: string;
      };
      return {
        rightCornerLogoDataUrl:
          typeof parsed.rightCornerLogoDataUrl === 'string'
            ? parsed.rightCornerLogoDataUrl
            : '/logo.png',
        leftCornerLogoDataUrl:
          typeof parsed.leftCornerLogoDataUrl === 'string' ? parsed.leftCornerLogoDataUrl : ''
      };
    }
  } catch {
    // ignore
  }
  return { rightCornerLogoDataUrl: '/logo.png', leftCornerLogoDataUrl: '' };
}

function clearLegacyStorageOnce() {
  try {
    localStorage.removeItem('cricket_cam_tournaments_v1');
    localStorage.removeItem('cricket_cam_active_tour_v1');
    localStorage.removeItem('cricket_cam_active_match_v1');
    localStorage.removeItem('cricket_cam_visual_v1');
    localStorage.removeItem('sports_cam_pro_scoreboard_v1');
  } catch {
    // ignore
  }
}

function loadInitialTournaments(): CricketTournament[] {
  clearLegacyStorageOnce();
  try {
    const raw = localStorage.getItem(STORAGE_TOURNAMENTS);
    if (raw) {
      const parsed = JSON.parse(raw) as CricketTournament[];
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return [];
}

function loadInitialVisual(): ScoreboardVisualConfig {
  try {
    const raw = localStorage.getItem(STORAGE_VISUAL);
    if (raw) return JSON.parse(raw) as ScoreboardVisualConfig;
  } catch {
    // ignore
  }
  return createDefaultVisualConfig();
}

export function App() {
  const params = new URLSearchParams(window.location.search);
  const watchRoom = params.get('watch');
  const scorerRoom = params.get('scorer');

  const [authStatus, setAuthStatus] = useState<'checking' | 'authenticated' | 'unauthenticated'>(
    'checking'
  );
  const [authUsername, setAuthUsername] = useState<string>('');
  const [deviceMode, setDeviceMode] = useState<'studio' | 'scorer'>(
    scorerRoom ? 'scorer' : 'studio'
  );

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.authenticated) {
          setAuthUsername(data.username || '');
          setAuthStatus('authenticated');
        } else {
          setAuthStatus('unauthenticated');
        }
      })
      .catch(() => {
        if (!cancelled) setAuthStatus('unauthenticated');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogout = async () => {
    await fetch('/api/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    setAuthUsername('');
    setAuthStatus('unauthenticated');
  };

  if (authStatus === 'checking') {
    return <div className="auth-loading-screen">Checking authorization...</div>;
  }

  if (authStatus === 'unauthenticated') {
    return (
      <LoginPage
        onLoginSuccess={(user) => {
          setAuthUsername(user);
          setAuthStatus('authenticated');
        }}
      />
    );
  }

  if (watchRoom) {
    return <ViewerPage roomId={watchRoom} />;
  }

  if (deviceMode === 'scorer') {
    return (
      <RemoteScorerPage
        initialRoomId={scorerRoom || undefined}
        username={authUsername}
        onBackToCameraStudio={() => setDeviceMode('studio')}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <CricketBroadcastStudio
      username={authUsername}
      onLogout={handleLogout}
      onSwitchToScorerMode={() => setDeviceMode('scorer')}
    />
  );
}

const CricketBroadcastStudio: React.FC<{
  username: string;
  onLogout: () => void;
  onSwitchToScorerMode: () => void;
}> = ({ username, onLogout, onSwitchToScorerMode }) => {
  const [tournaments, setTournaments] = useState<CricketTournament[]>(loadInitialTournaments);
  const [activeTournamentId, setActiveTournamentId] = useState<string>(() => {
    const saved = localStorage.getItem(STORAGE_ACTIVE_TOUR);
    return saved || '';
  });

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) || tournaments[0] || null,
    [tournaments, activeTournamentId]
  );

  const [match, setMatch] = useState<CricketMatchState | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_MATCH);
      if (raw) {
        const parsed = JSON.parse(raw) as CricketMatchState | null;
        if (parsed && parsed.innings && parsed.teamAId && parsed.teamBId) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return null;
  });

  const [visual, setVisual] = useState<ScoreboardVisualConfig>(loadInitialVisual);
  const [overlay, setOverlay] = useState<OverlayConfig>(() => {
    const logos = loadInitialLogos();
    return {
      showLiveBadge: true,
      liveBadgeText: 'LIVE',
      showViewerCount: true,
      showTicker: false,
      tickerText: '',
      showLowerThird: false,
      lowerThirdTitle: '',
      lowerThirdSubtitle: '',
      watermarkText: '',
      rightCornerLogoDataUrl: logos.rightCornerLogoDataUrl,
      leftCornerLogoDataUrl: logos.leftCornerLogoDataUrl,
      hudMode: 'auto',
      breakHeading: '',
      breakSubheading: '',
      showSquadCard: 'none',
      activeBanner: null
    };
  });
  const [activeTab, setActiveTab] = useState<StudioTab>('tournament');
  const [activeView, setActiveView] = useState<AppView>('studio');
  const [showHotkeys, setShowHotkeys] = useState(false);
  const [showWicketModal, setShowWicketModal] = useState(false);
  const [isWideStage, setIsWideStage] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [dbMode, setDbMode] = useState<'postgres' | 'local-file' | 'offline'>('offline');
  const [dbSyncing, setDbSyncing] = useState(false);
  const { canInstall, promptInstall } = usePwaInstall();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<{ offsetX: number; offsetY: number } | null>(null);
  const dbHydratedRef = useRef(false);
  const skipNextDbSaveRef = useRef(false);
  const autoWideFromRotateRef = useRef(false);
  const manualExitLandscapeRef = useRef(false);

  // Auto enter wide full-screen when mobile rotates to landscape
  useEffect(() => {
    const checkLandscape = () => {
      const isTouch =
        window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
      if (!isTouch) return;
      const isLandscape = window.innerWidth > window.innerHeight && window.innerHeight <= 600;
      if (isLandscape && activeView === 'studio') {
        if (!manualExitLandscapeRef.current) {
          autoWideFromRotateRef.current = true;
          setIsWideStage(true);
        }
      } else {
        manualExitLandscapeRef.current = false;
        if (autoWideFromRotateRef.current) {
          autoWideFromRotateRef.current = false;
          setIsWideStage(false);
        }
      }
    };
    checkLandscape();
    window.addEventListener('resize', checkLandscape);
    window.addEventListener('orientationchange', checkLandscape);
    return () => {
      window.removeEventListener('resize', checkLandscape);
      window.removeEventListener('orientationchange', checkLandscape);
    };
  }, [activeView]);

  const teamA = useMemo(() => {
    if (!activeTournament || !match) return null;
    return activeTournament.teams.find((t) => t.id === match.teamAId) || null;
  }, [activeTournament, match]);

  const teamB = useMemo(() => {
    if (!activeTournament || !match) return null;
    return activeTournament.teams.find((t) => t.id === match.teamBId) || null;
  }, [activeTournament, match]);

  const batTeam =
    match && teamA && teamB
      ? match.innings.battingTeamId === teamA.id
        ? teamA
        : teamB
      : null;
  const bowlTeam =
    match && teamA && teamB
      ? match.innings.bowlingTeamId === teamA.id
        ? teamA
        : teamB
      : null;

  const effectiveVisual = useMemo<ScoreboardVisualConfig>(
    () => ({
      ...visual,
      theme:
        activeTournament?.hudTheme === 'flame-chevron'
          ? 'flame-chevron'
          : activeTournament?.hudTheme
          ? 'broadcast-dark'
          : visual.theme === 'flame-chevron'
          ? 'flame-chevron'
          : 'broadcast-dark',
      template: activeTournament?.hudTemplate || visual.template
    }),
    [visual, activeTournament?.hudTheme, activeTournament?.hudTemplate]
  );

  const handleVisualChange: React.Dispatch<React.SetStateAction<ScoreboardVisualConfig>> =
    useCallback(
      (updater) => {
        const next = typeof updater === 'function' ? updater(effectiveVisual) : updater;
        setVisual(next);
        if (
          activeTournament &&
          (next.theme !== (activeTournament.hudTheme || visual.theme) ||
            next.template !== (activeTournament.hudTemplate || visual.template))
        ) {
          setTournaments((prev) =>
            prev.map((t) =>
              t.id === activeTournament.id
                ? { ...t, hudTheme: next.theme, hudTemplate: next.template }
                : t
            )
          );
        }
      },
      [effectiveVisual, activeTournament, visual.theme, visual.template]
    );

  // Initial hydration from backend database (/api/state)
  useEffect(() => {
    let cancelled = false;
    fetch('/api/state', { credentials: 'include' })
      .then((r) => {
        if (r.status === 401) {
          onLogout();
          throw new Error('Unauthorized');
        }
        return r.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (data?.db?.mode) {
          setDbMode(data.db.mode);
        }
        const serverTours = Array.isArray(data?.tournaments) ? data.tournaments : [];
        const serverMatch = data?.activeMatch || null;
        if (serverTours.length > 0 || serverMatch) {
          skipNextDbSaveRef.current = true;
          setTournaments(serverTours);
          setActiveTournamentId(data.activeTournamentId || serverTours[0]?.id || '');
          setMatch(serverMatch);
          if (data.visual) setVisual(data.visual);
        }
      })
      .catch(() => {
        if (!cancelled) setDbMode('offline');
      })
      .finally(() => {
        if (!cancelled) dbHydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist corner logos locally
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_LOGOS,
        JSON.stringify({
          rightCornerLogoDataUrl: overlay.rightCornerLogoDataUrl ?? '',
          leftCornerLogoDataUrl: overlay.leftCornerLogoDataUrl ?? ''
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [overlay.rightCornerLogoDataUrl, overlay.leftCornerLogoDataUrl]);

  // Track fullscreen changes & unlock orientation on exit
  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsNativeFullscreen(active);
      if (!active) {
        try {
          (screen.orientation as { unlock?: () => void })?.unlock?.();
        } catch {
          // ignore
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Persist state in localStorage + sync to backend DB
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_TOURNAMENTS, JSON.stringify(tournaments));
      localStorage.setItem(STORAGE_ACTIVE_TOUR, activeTournament?.id || '');
      if (match) {
        localStorage.setItem(STORAGE_MATCH, JSON.stringify(match));
      } else {
        localStorage.removeItem(STORAGE_MATCH);
      }
      localStorage.setItem(STORAGE_VISUAL, JSON.stringify(visual));
    } catch {
      // ignore storage quota errors
    }

    if (!dbHydratedRef.current) return;
    if (skipNextDbSaveRef.current) {
      skipNextDbSaveRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      setDbSyncing(true);
      fetch('/api/state', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournaments,
          activeTournamentId: activeTournament?.id || '',
          activeMatch: match,
          visual
        })
      })
        .then((r) => r.json())
        .then((res) => {
          if (res?.db?.mode) setDbMode(res.db.mode);
        })
        .catch(() => {})
        .finally(() => setDbSyncing(false));
    }, 450);

    return () => window.clearTimeout(timer);
  }, [tournaments, activeTournament?.id, match, visual]);

  // Keep match tournament metadata synced or clear match if teams were deleted
  useEffect(() => {
    if (!match) return;
    if (!activeTournament || !teamA || !teamB) {
      setMatch(null);
      return;
    }
    if (match.tournamentId === activeTournament.id && match.tournamentName !== activeTournament.name) {
      setMatch((prev) => (prev ? { ...prev, tournamentName: activeTournament.name } : null));
    }
  }, [activeTournament, match, teamA, teamB]);

  const getOutputStreamProxyRef = useRef<() => MediaStream | null>(() => null);

  const {
    broadcastState,
    lanUrls,
    setRoomId,
    startWebRTCBroadcast,
    stopWebRTCBroadcast,
    startRtmpBroadcast,
    stopRtmpBroadcast
  } = useLiveBroadcast(() => getOutputStreamProxyRef.current(), match, teamA, teamB);

  const {
    canvasRef,
    settings,
    setSettings,
    videoDevices,
    audioDevices,
    cameraError,
    audioLevel,
    isRecording,
    recordingSeconds,
    clips,
    scoreboardBoundsRef,
    startCamera,
    startScreenShare,
    loadVideoFile,
    useDemoMode,
    startRecording,
    stopRecording,
    deleteClip,
    getOutputStream,
    triggerSfx
  } = useCameraRecorder(
    match,
    teamA,
    teamB,
    effectiveVisual,
    overlay,
    broadcastState.isLiveWebRTC,
    broadcastState.viewerCount,
    activeTournament
      ? {
          name: activeTournament.name,
          venue: activeTournament.venue,
          format: activeTournament.format,
          oversPerInnings: activeTournament.oversPerInnings,
          logoDataUrl: activeTournament.logoDataUrl
        }
      : null
  );

  useEffect(() => {
    getOutputStreamProxyRef.current = getOutputStream;
  }, [getOutputStream]);

  // Dual-device real-time sync (Camera Host <-> 2nd Device Remote Scorer)
  const skipNextStudioPushRef = useRef(false);

  const handleRemoteStateReceived = useCallback((remote: SyncedStudioPayload) => {
    skipNextStudioPushRef.current = true;
    setTournaments(Array.isArray(remote.tournaments) ? remote.tournaments : []);
    setActiveTournamentId(remote.activeTournamentId || '');
    setMatch(remote.match || null);
    if (remote.visual) setVisual(remote.visual);
    if (remote.overlay) setOverlay(remote.overlay);
  }, []);

  const takeSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `cricket-cam-${Date.now()}.png`;
    a.click();
  }, [canvasRef]);

  const handleRemoteCommand = useCallback(
    (cmd: { command: string; payload?: unknown }) => {
      if (cmd.command === 'toggle-record') {
        if (isRecording) stopRecording();
        else startRecording();
      } else if (cmd.command === 'toggle-mic') {
        setSettings((p) => ({ ...p, micEnabled: !p.micEnabled }));
      } else if (cmd.command === 'snapshot') {
        takeSnapshot();
      } else if (cmd.command === 'trigger-sfx' && typeof cmd.payload === 'string') {
        triggerSfx(cmd.payload as 'whistle' | 'horn' | 'buzzer' | 'chime');
      }
    },
    [isRecording, startRecording, stopRecording, setSettings, takeSnapshot, triggerSfx]
  );

  const studioSyncPayload = useMemo<SyncedStudioPayload>(
    () => ({
      tournaments,
      activeTournamentId: activeTournament?.id || '',
      match,
      visual,
      overlay
    }),
    [tournaments, activeTournament?.id, match, visual, overlay]
  );

  const { scorerCount, pushState } = useStudioSync({
    role: 'camera',
    roomId: broadcastState.roomId,
    enabled: true,
    state: studioSyncPayload,
    onRemoteStateReceived: handleRemoteStateReceived,
    onRemoteCommand: handleRemoteCommand
  });

  useEffect(() => {
    if (skipNextStudioPushRef.current) {
      skipNextStudioPushRef.current = false;
      return;
    }
    pushState(studioSyncPayload);
  }, [studioSyncPayload, pushState]);

  const triggerBanner = useCallback(
    (
      text: string,
      subtext: string,
      color: string,
      variant: 'scorecard-swipe' | 'top' = 'top'
    ) => {
      const now = Date.now();
      setOverlay((prev) => ({
        ...prev,
        activeBanner: {
          id: now,
          text,
          subtext,
          accentColor: color,
          startedAt: now,
          expiresAt: now + 3400,
          variant
        }
      }));
    },
    []
  );

  const updateActiveMatch = useCallback(
    (updater: (prev: CricketMatchState) => CricketMatchState) => {
      setMatch((prev) => (prev ? updater(prev) : null));
    },
    []
  );

  const quickBall = useCallback(
    (runs: number, isWicket = false) => {
      if (
        !match ||
        !batTeam ||
        !bowlTeam ||
        isFirstInningsFinished(match) ||
        match.resultMessage
      ) {
        return;
      }
      if (isWicket) {
        setShowWicketModal(true);
        return;
      }
      const nextTeamRuns = match.innings.runs + runs;
      const nextTeamWickets = Math.min(
        match.maxWickets || 10,
        match.innings.wickets + (isWicket ? 1 : 0)
      );
      const nextTeamLegalBalls = match.innings.legalBalls + 1;
      const autoResult = evaluateSecondInningsResult({
        inningsNumber: match.inningsNumber,
        targetRuns: match.targetRuns,
        maxOvers: match.maxOvers,
        maxWickets: match.maxWickets || 10,
        runs: nextTeamRuns,
        wickets: nextTeamWickets,
        legalBalls: nextTeamLegalBalls,
        batTeam,
        bowlTeam,
        superOverCount: match.superOverCount
      });

      setMatch((prev) => {
        if (!prev) return null;
        const inn = prev.innings;
        const strikerId = inn.strikerId;
        const nonStrikerId = inn.nonStrikerId;
        const bowlerId = inn.bowlerId;

        const curBatter = inn.batterStats[strikerId] || {
          playerId: strikerId,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: false
        };
        const curBowler = inn.bowlerStats[bowlerId] || {
          playerId: bowlerId,
          balls: 0,
          runs: 0,
          wickets: 0,
          maidens: 0
        };

        const nextLegalBalls = inn.legalBalls + 1;
        const overCompleted = nextLegalBalls > 0 && nextLegalBalls % 6 === 0;
        let nextStriker = strikerId;
        let nextNonStriker = nonStrikerId;
        if (runs % 2 === 1) [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
        if (overCompleted) [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];

        if (isWicket) {
          const playingBat = getPlayingPlayersForTeam(prev, batTeam);
          const nextBat = playingBat.find(
            (p) => p.id !== strikerId && p.id !== nonStrikerId && !inn.batterStats[p.id]?.isOut
          );
          if (nextBat) nextStriker = nextBat.id;
        }

        const label = isWicket ? 'W' : String(runs);
        return {
          ...prev,
          phase: 'live',
          matchStatusText: autoResult ? autoResult.resultText.toUpperCase() : prev.matchStatusText,
          resultWinnerId: autoResult ? autoResult.winnerTeamId : prev.resultWinnerId,
          resultMessage: autoResult ? autoResult.resultText : prev.resultMessage,
          innings: {
            ...inn,
            runs: inn.runs + runs,
            wickets: Math.min(prev.maxWickets || 10, inn.wickets + (isWicket ? 1 : 0)),
            legalBalls: nextLegalBalls,
            strikerId: nextStriker,
            nonStrikerId: nextNonStriker,
            recentBalls: [...inn.recentBalls.slice(-17), label],
            batterStats: {
              ...inn.batterStats,
              [strikerId]: {
                ...curBatter,
                runs: curBatter.runs + runs,
                balls: curBatter.balls + 1,
                fours: curBatter.fours + (runs === 4 ? 1 : 0),
                sixes: curBatter.sixes + (runs === 6 ? 1 : 0),
                isOut: isWicket ? true : curBatter.isOut
              }
            },
            bowlerStats: {
              ...inn.bowlerStats,
              [bowlerId]: {
                ...curBowler,
                balls: curBowler.balls + 1,
                runs: curBowler.runs + runs,
                wickets: curBowler.wickets + (isWicket ? 1 : 0)
              }
            },
            history: [
              ...inn.history,
              {
                label,
                runsToTeam: runs,
                runsToBatter: runs,
                runsToBowler: runs,
                isLegalBall: true,
                isWicket,
                strikerId,
                nonStrikerId,
                bowlerId,
                wasFour: runs === 4,
                wasSix: runs === 6
              }
            ]
          }
        };
      });

      if (autoResult && !match.resultMessage) {
        const isTie = !autoResult.winnerTeamId;
        const stageResult = [
          match.matchStage,
          isTie ? 'Scores level — Super Over option ready' : autoResult.resultText
        ]
          .filter(Boolean)
          .join('  •  ');
        triggerBanner(
          isTie ? 'MATCH TIED!' : 'MATCH RESULT',
          stageResult,
          isTie ? '#f59e0b' : '#16a34a',
          'scorecard-swipe'
        );
      } else if (isWicket) {
        triggerBanner('WICKET!', `${bowlTeam.name} breakthrough!`, '#dc2626', 'scorecard-swipe');
      } else if (runs === 6) {
        triggerBanner('MAXIMUM SIX!', 'Massive hit!', '#16a34a', 'scorecard-swipe');
      } else if (runs === 4) {
        triggerBanner('FOUR RUNS!', 'Crisp boundary!', '#0284c7', 'scorecard-swipe');
      }
    },
    [match, batTeam, bowlTeam, triggerBanner]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === '0') quickBall(0);
      else if (e.key === '1') quickBall(1);
      else if (e.key === '2') quickBall(2);
      else if (e.key === '4') quickBall(4);
      else if (e.key === '6') quickBall(6);
      else if (e.key.toLowerCase() === 'w') quickBall(0, true);
      else if (e.key.toLowerCase() === 'r') {
        if (isRecording) stopRecording();
        else startRecording();
      } else if (e.key.toLowerCase() === 'h') {
        setVisual((p) => ({ ...p, showScoreboard: !p.showScoreboard }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isRecording, quickBall, startRecording, stopRecording]);

  // Drag scoreboard on canvas
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const bounds = scoreboardBoundsRef.current;
    if (!canvas || !bounds) return;

    const rect = canvas.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const cy = ((e.clientY - rect.top) / rect.height) * canvas.height;

    if (
      cx >= bounds.x &&
      cx <= bounds.x + bounds.width &&
      cy >= bounds.y &&
      cy <= bounds.y + bounds.height
    ) {
      draggingRef.current = { offsetX: cx - bounds.x, offsetY: cy - bounds.y };
      canvas.setPointerCapture(e.pointerId);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const cy = ((e.clientY - rect.top) / rect.height) * canvas.height;

    const nx = Math.max(0, Math.min(0.95, (cx - draggingRef.current.offsetX) / canvas.width));
    const ny = Math.max(0, Math.min(0.95, (cy - draggingRef.current.offsetY) / canvas.height));

    setVisual((p) => ({ ...p, position: 'custom', customX: nx, customY: ny }));
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingRef.current && canvasRef.current) {
      draggingRef.current = null;
      try {
        canvasRef.current.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const toggleFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    const orientationApi = screen.orientation as {
      lock?: (mode: string) => Promise<void>;
      unlock?: () => void;
    };

    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      manualExitLandscapeRef.current = true;
      autoWideFromRotateRef.current = false;
      setIsWideStage(false);
      try {
        orientationApi?.unlock?.();
      } catch {
        // ignore
      }
      return;
    }

    if (isWideStage) {
      manualExitLandscapeRef.current = true;
      autoWideFromRotateRef.current = false;
      setIsWideStage(false);
      try {
        orientationApi?.unlock?.();
      } catch {
        // ignore
      }
      return;
    }

    manualExitLandscapeRef.current = false;

    if (el.requestFullscreen) {
      el.requestFullscreen()
        .then(() => {
          orientationApi?.lock?.('landscape')?.catch?.(() => {});
        })
        .catch(() => {
          setIsWideStage(true);
          orientationApi?.lock?.('landscape')?.catch?.(() => {});
        });
    } else {
      setIsWideStage(true);
      orientationApi?.lock?.('landscape')?.catch?.(() => {});
    }
  };

  const handleClearAllData = () => {
    setTournaments([]);
    setActiveTournamentId('');
    setMatch(null);
    setOverlay((p) => ({
      ...p,
      hudMode: 'auto',
      breakHeading: '',
      breakSubheading: '',
      previewMatchup: null
    }));
    try {
      localStorage.removeItem(STORAGE_TOURNAMENTS);
      localStorage.removeItem(STORAGE_ACTIVE_TOUR);
      localStorage.removeItem(STORAGE_MATCH);
    } catch {
      // ignore
    }
  };

  const handleFinishMatch = (winnerTeamId: string | undefined, resultText: string) => {
    if (!match || !activeTournament || !teamA || !teamB) return;

    const currentSnap: InningsSnapshot = {
      battingTeamId: match.innings.battingTeamId,
      bowlingTeamId: match.innings.bowlingTeamId,
      runs: match.innings.runs,
      wickets: match.innings.wickets,
      legalBalls: match.innings.legalBalls,
      batterStats: match.innings.batterStats,
      bowlerStats: match.innings.bowlerStats
    };

    const record: TournamentMatchRecord = {
      id: match.id,
      tournamentId: activeTournament.id,
      matchStage: match.matchStage,
      venue: match.venue,
      maxOvers: match.mainMatchMaxOvers ?? match.maxOvers,
      teamAId: teamA.id,
      teamBId: teamB.id,
      teamAName: teamA.name,
      teamBName: teamB.name,
      teamAShort: teamA.shortName,
      teamBShort: teamB.shortName,
      innings1: match.mainMatchInnings1 || (match.firstInnings ? match.firstInnings : currentSnap),
      innings2: match.mainMatchInnings2 || (match.firstInnings ? currentSnap : undefined),
      winnerTeamId,
      resultText,
      completedAt: new Date().toISOString()
    };

    setTournaments((prev) =>
      prev.map((t) => {
        if (t.id !== activeTournament.id) return t;
        const nextEliminated = new Set<string>(t.eliminatedTeamIds || []);
        if (t.structure === 'knockout' && winnerTeamId) {
          const loserId = winnerTeamId === teamA.id ? teamB.id : teamA.id;
          nextEliminated.add(loserId);
        }
        return {
          ...t,
          eliminatedTeamIds: Array.from(nextEliminated),
          matches: [...(t.matches || []).filter((m) => m.id !== record.id), record]
        };
      })
    );
    const stageAndTeams = [match.matchStage, `${teamA.shortName} vs ${teamB.shortName}`, resultText]
      .filter(Boolean)
      .join('  •  ');
    const bannerSub = [match.matchStage, resultText].filter(Boolean).join('  •  ');
    setMatch(null);
    setOverlay((prev) => ({
      ...prev,
      hudMode: 'auto',
      breakHeading: 'MATCH RESULT',
      breakSubheading: stageAndTeams,
      previewMatchup: {
        teamA,
        teamB,
        tournamentName: activeTournament.name,
        matchStage: match.matchStage,
        maxOvers: match.mainMatchMaxOvers ?? match.maxOvers,
        venue: match.venue,
        resultText
      }
    }));
    setActiveTab('tournament');
    triggerBanner('MATCH RESULT', bannerSub, '#16a34a', 'scorecard-swipe');
  };

  const handleDeleteMatchRecord = (tournamentId: string, matchId: string) => {
    setTournaments((prev) =>
      prev.map((t) =>
        t.id === tournamentId
          ? { ...t, matches: (t.matches || []).filter((m) => m.id !== matchId) }
          : t
      )
    );
  };

  return (
    <div className="studio-shell">
      <header className="studio-topbar">
        <div className="brand-block">
          <img src="/logo.png" alt="Bajrang Pro Cam Logo" className="brand-logo-img" />
          <div>
            <div className="brand-title">BAJRANG PRO CAM</div>
            <div className="brand-sub">Live Tournament Broadcast &amp; Scoreboard Studio</div>
          </div>
          <div className="view-switcher">
            <button
              className={`view-pill ${activeView === 'studio' ? 'view-pill-active' : ''}`}
              onClick={() => setActiveView('studio')}
            >
              <Video size={14} /> Live Studio
            </button>
            <button
              className={`view-pill ${activeView === 'my-tournaments' ? 'view-pill-active' : ''}`}
              onClick={() => setActiveView('my-tournaments')}
            >
              <BarChart3 size={14} /> My Tournaments ({tournaments.length})
            </button>
            <button
              className="view-pill"
              onClick={onSwitchToScorerMode}
              title="Use this device as Remote Scorer for another Camera device"
            >
              <Smartphone size={14} /> Remote Scorer
            </button>
          </div>
          {scorerCount > 0 && (
            <span className="status-pill status-ok">
              Scorer Linked ({scorerCount})
            </span>
          )}
          {activeTournament && <span className="sport-badge">{activeTournament.name}</span>}
        </div>

        <div className="topbar-actions">
          {canInstall && (
            <button
              className="btn btn-primary btn-sm"
              onClick={() => promptInstall()}
              title="Install Bajrang Pro Cam as Android App"
            >
              <Download size={14} /> Install App
            </button>
          )}
          <span
            className={`status-pill ${
              dbMode === 'postgres' ? 'status-ok' : 'status-warn'
            }`}
            title={
              dbMode === 'postgres'
                ? 'Connected to PostgreSQL Cloud Database'
                : 'Using local file store (set DATABASE_URL for Cloud Postgres)'
            }
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Database size={11} />
            {dbSyncing
              ? 'Saving...'
              : dbMode === 'postgres'
              ? 'Cloud DB'
              : dbMode === 'local-file'
              ? 'Local DB'
              : 'Offline'}
          </span>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() =>
              startCamera({
                deviceId: '',
                facingMode: settings.facingMode === 'environment' ? 'user' : 'environment'
              })
            }
            title="Switch Back / Front Camera"
          >
            <RefreshCw size={14} />
            {settings.facingMode === 'environment' ? 'Back Cam' : 'Front Cam'}
          </button>

          <button
            className={`btn btn-sm ${settings.micEnabled ? 'btn-secondary' : 'btn-danger'}`}
            onClick={() => setSettings((p) => ({ ...p, micEnabled: !p.micEnabled }))}
          >
            {settings.micEnabled ? <Mic size={15} /> : <MicOff size={15} />}
            {settings.micEnabled ? 'Mic On' : 'Muted'}
          </button>

          <button
            className={`btn btn-sm ${isRecording ? 'btn-danger' : 'btn-secondary'}`}
            onClick={isRecording ? stopRecording : startRecording}
          >
            {isRecording ? <Square size={14} /> : <Circle size={14} className="rec-dot" />}
            {isRecording ? `Stop (${formatClock(recordingSeconds)})` : 'Record'}
          </button>

          <button
            className={`btn btn-sm ${broadcastState.isLiveWebRTC ? 'btn-danger' : 'btn-primary'}`}
            onClick={() =>
              broadcastState.isLiveWebRTC ? stopWebRTCBroadcast() : startWebRTCBroadcast()
            }
          >
            <Radio size={15} />
            {broadcastState.isLiveWebRTC ? `Live (${broadcastState.viewerCount})` : 'Go Live'}
          </button>

          <button className="btn btn-ghost btn-sm" onClick={takeSnapshot} title="Save PNG Snapshot">
            <Camera size={15} />
          </button>
          <button className="btn btn-ghost btn-sm" onClick={toggleFullscreen} title="Fullscreen Preview">
            <Maximize2 size={15} />
          </button>
          <button
            className="btn btn-ghost btn-sm"
            onClick={() => setShowHotkeys((s) => !s)}
            title="Keyboard Shortcuts"
          >
            <Keyboard size={15} />
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={onLogout}
            title={`Signed in as ${username} — Sign Out`}
          >
            <LogOut size={14} /> Logout
          </button>
        </div>
      </header>

      {showHotkeys && (
        <div className="hotkey-bar">
          <span><strong>0 / 1 / 2 / 4 / 6</strong> : Score Runs</span>
          <span><strong>W</strong> : Wicket</span>
          <span><strong>R</strong> : Record / Stop</span>
          <span><strong>H</strong> : Hide/Show Scoreboard</span>
          <span><strong>Tip</strong> : Drag scoreboard directly on video!</span>
        </div>
      )}

      {cameraError && (
        <div className="alert-banner">
          <span>{cameraError}</span>
          <button className="btn btn-secondary btn-xs" onClick={() => startCamera()}>
            Retry Camera
          </button>
        </div>
      )}

      <div
        className="studio-main"
        style={{ display: activeView === 'studio' ? undefined : 'none' }}
      >
        {/* Live Preview Stage */}
        <section className="stage-column">
          <div
            className={`stage-wrapper ${isWideStage ? 'stage-wide-fixed' : ''}`}
            ref={stageRef}
          >
            <canvas
              ref={canvasRef}
              className="broadcast-canvas"
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
            />
            {(isWideStage || isNativeFullscreen) && (
              <button
                type="button"
                className="btn btn-secondary btn-xs stage-exit-wide-btn"
                onClick={toggleFullscreen}
              >
                Exit Wide
              </button>
            )}
          </div>

          {/* Quick Cricket Scoring Strip */}
          <div className="quick-bar">
            {match && batTeam ? (
              <>
                <div className="quick-team">
                  <span className="dot" style={{ background: batTeam.primaryColor }} />
                  <strong>{batTeam.shortName}</strong>
                  <span className="quick-score">
                    {match.innings.runs}/{match.innings.wickets}
                  </span>
                  <span className="quick-clock">
                    ({formatOvers(match.innings.legalBalls)}/{match.maxOvers})
                  </span>
                </div>

                <div className="quick-center">
                  <button className="btn btn-secondary btn-xs" onClick={() => quickBall(0)}>0</button>
                  <button className="btn btn-secondary btn-xs" onClick={() => quickBall(1)}>1</button>
                  <button className="btn btn-secondary btn-xs" onClick={() => quickBall(2)}>2</button>
                  <button className="btn btn-primary btn-xs" onClick={() => quickBall(4)}>4</button>
                  <button className="btn btn-primary btn-xs" onClick={() => quickBall(6)}>6</button>
                  <button className="btn btn-danger btn-xs" onClick={() => quickBall(0, true)}>OUT</button>
                </div>
              </>
            ) : (
              <div className="quick-team">
                <span className="muted-note">
                  No active match — create a tournament, add teams &amp; players, then load a match.
                </span>
              </div>
            )}

            <div className="quick-team">
              {clips.length > 0 && (
                <a href={clips[0].url} download={clips[0].name} className="btn btn-primary btn-xs">
                  <Download size={12} /> Latest Clip
                </a>
              )}
              <button
                className="btn btn-secondary btn-xs"
                onClick={toggleFullscreen}
                title="Expand to Wide Fullscreen"
              >
                <Maximize2 size={12} /> Wide
              </button>
              <button
                className="btn btn-secondary btn-xs"
                onClick={() => setActiveTab('tournament')}
              >
                <Shield size={12} /> Setup Teams
              </button>
            </div>
          </div>
        </section>

        {/* Right Control Dock */}
        <aside className="control-dock">
          <nav className="dock-tabs dock-tabs-5">
            <button
              className={`dock-tab ${activeTab === 'tournament' ? 'dock-tab-active' : ''}`}
              onClick={() => setActiveTab('tournament')}
            >
              <Shield size={14} /> Teams
            </button>
            <button
              className={`dock-tab ${activeTab === 'scoring' ? 'dock-tab-active' : ''}`}
              onClick={() => setActiveTab('scoring')}
            >
              <Trophy size={14} /> Score
            </button>
            <button
              className={`dock-tab ${activeTab === 'design' ? 'dock-tab-active' : ''}`}
              onClick={() => setActiveTab('design')}
            >
              <Palette size={14} /> Design
            </button>
            <button
              className={`dock-tab ${activeTab === 'live' ? 'dock-tab-active' : ''}`}
              onClick={() => setActiveTab('live')}
            >
              <Radio size={14} /> Live
            </button>
            <button
              className={`dock-tab ${activeTab === 'camera' ? 'dock-tab-active' : ''}`}
              onClick={() => setActiveTab('camera')}
            >
              <Sliders size={14} /> Cam ({clips.length})
            </button>
          </nav>

          <div className="dock-content">
            {activeTab === 'tournament' && (
              <TournamentManagerPanel
                tournaments={tournaments}
                activeTournament={activeTournament}
                activeMatchTeamAId={teamA?.id || ''}
                activeMatchTeamBId={teamB?.id || ''}
                onSelectTournament={(id) => {
                  setActiveTournamentId(id);
                  if (!match || match.tournamentId !== id) {
                    setOverlay((p) => ({
                      ...p,
                      hudMode: 'auto',
                      breakHeading: '',
                      breakSubheading: '',
                      previewMatchup: null
                    }));
                  }
                }}
                onCreateTournament={(t) => {
                  setTournaments((prev) => [t, ...prev]);
                  setActiveTournamentId(t.id);
                  setMatch(null);
                  setOverlay((p) => ({
                    ...p,
                    hudMode: 'auto',
                    breakHeading: '',
                    breakSubheading: '',
                    previewMatchup: null
                  }));
                }}
                onUpdateTournament={(updated) => {
                  if (updated.hudTemplate && updated.hudTemplate !== activeTournament?.hudTemplate) {
                    setVisual((v) => ({
                      ...v,
                      template: updated.hudTemplate!,
                      position:
                        updated.hudTemplate === 'top-bar'
                          ? 'top-center'
                          : updated.hudTemplate === 'corner-bug'
                          ? 'top-left'
                          : 'bottom-center'
                    }));
                  }
                  setTournaments((prev) =>
                    prev.map((t) => (t.id === updated.id ? updated : t))
                  );
                }}
                onDeleteTournament={(id) => {
                  const next = tournaments.filter((t) => t.id !== id);
                  setTournaments(next);
                  setActiveTournamentId(next[0]?.id || '');
                  setMatch(null);
                  setOverlay((p) => ({
                    ...p,
                    hudMode: 'auto',
                    breakHeading: '',
                    breakSubheading: '',
                    previewMatchup: null
                  }));
                }}
                onClearAllData={handleClearAllData}
                onShowBreakHud={() => {
                  setOverlay((p) => ({
                    ...p,
                    hudMode: match ? 'break' : 'auto',
                    breakHeading: '',
                    breakSubheading: '',
                    previewMatchup: null
                  }));
                }}
                onPreviewUpcomingMatch={(info) => {
                  setOverlay((prev) => ({
                    ...prev,
                    hudMode: 'break',
                    breakHeading: `${info.teamAName} VS ${info.teamBName}`,
                    breakSubheading: `${info.tournamentName}  •  ${info.matchStage}  •  ${info.maxOvers} Overs`,
                    previewMatchup: {
                      teamA: info.teamA,
                      teamB: info.teamB,
                      tournamentName: info.tournamentName,
                      matchStage: info.matchStage,
                      maxOvers: info.maxOvers,
                      venue: info.venue
                    }
                  }));
                }}
                onStartMatch={(params) => {
                  if (!activeTournament) return;
                  const tA = activeTournament.teams.find((t) => t.id === params.teamAId);
                  const tB = activeTournament.teams.find((t) => t.id === params.teamBId);
                  if (!tA || !tB) return;
                  const createdMatch = createMatchFromTeams(activeTournament, tA, tB, params);
                  setTournaments((prev) =>
                    prev.map((tour) =>
                      tour.id === activeTournament.id
                        ? {
                            ...tour,
                            teams: tour.teams.map((tm) => {
                              if (tm.id === tA.id) {
                                return { ...tm, lastPlayingIds: createdMatch.playingTeamAIds };
                              }
                              if (tm.id === tB.id) {
                                return { ...tm, lastPlayingIds: createdMatch.playingTeamBIds };
                              }
                              return tm;
                            })
                          }
                        : tour
                    )
                  );
                  setMatch(createdMatch);
                  setOverlay((p) => ({ ...p, hudMode: 'auto', previewMatchup: null }));
                  setActiveTab('scoring');
                }}
              />
            )}

            {activeTab === 'scoring' && (
              <CricketScoringPanel
                match={match}
                teamA={teamA}
                teamB={teamB}
                overlay={overlay}
                setOverlay={setOverlay}
                onUpdateMatch={updateActiveMatch}
                onFinishMatch={handleFinishMatch}
                onGoToTeams={() => setActiveTab('tournament')}
                onTriggerBanner={triggerBanner}
                onTriggerSfx={triggerSfx}
              />
            )}

            {activeTab === 'design' && (
              <ScoreboardDesignPanel visual={effectiveVisual} onChange={handleVisualChange} />
            )}

            {activeTab === 'live' && (
              <OverlaysAndBroadcastPanel
                overlay={overlay}
                setOverlay={setOverlay}
                broadcastState={broadcastState}
                scorerCount={scorerCount}
                lanUrls={lanUrls}
                onSetRoomId={setRoomId}
                onStartWebRTC={startWebRTCBroadcast}
                onStopWebRTC={stopWebRTCBroadcast}
                onStartRtmp={startRtmpBroadcast}
                onStopRtmp={stopRtmpBroadcast}
              />
            )}

            {activeTab === 'camera' && (
              <CameraAndClipsPanel
                settings={settings}
                setSettings={setSettings}
                videoDevices={videoDevices}
                audioDevices={audioDevices}
                audioLevel={audioLevel}
                clips={clips}
                onStartCamera={startCamera}
                onStartScreenShare={startScreenShare}
                onLoadVideoFile={loadVideoFile}
                onUseDemoMode={useDemoMode}
                onDeleteClip={deleteClip}
              />
            )}
          </div>
        </aside>
      </div>

      {activeView === 'my-tournaments' && (
        <MyTournamentsSection
          tournaments={tournaments}
          activeMatch={match}
          onSelectTournamentForStudio={(id) => {
            setActiveTournamentId(id);
            if (!match || match.tournamentId !== id) {
              setOverlay((p) => ({
                ...p,
                hudMode: 'auto',
                breakHeading: '',
                breakSubheading: '',
                previewMatchup: null
              }));
            }
            setActiveView('studio');
            setActiveTab('tournament');
          }}
          onUpdateTournament={(updated) =>
            setTournaments((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
          }
          onDeleteTournament={(id) => {
            const next = tournaments.filter((t) => t.id !== id);
            setTournaments(next);
            if (activeTournamentId === id) {
              setActiveTournamentId(next[0]?.id || '');
            }
            if (match?.tournamentId === id) {
              setMatch(null);
            }
          }}
          onDeleteMatchRecord={handleDeleteMatchRecord}
          onBackToStudio={() => setActiveView('studio')}
          onGoToCreateTournament={() => {
            setActiveView('studio');
            setActiveTab('tournament');
          }}
        />
      )}

      {match && batTeam && bowlTeam && (
        <WicketTypeModal
          isOpen={showWicketModal}
          onClose={() => setShowWicketModal(false)}
          strikerId={match.innings.strikerId}
          nonStrikerId={match.innings.nonStrikerId}
          activeBatPlayers={getPlayingPlayersForTeam(match, batTeam)}
          activeBowlPlayers={getPlayingPlayersForTeam(match, bowlTeam)}
          bowlerName={
            bowlTeam.players.find((p) => p.id === match.innings.bowlerId)?.name || 'Bowler'
          }
          onConfirm={(payload: WicketConfirmPayload) => {
            const runs = payload.completedRuns;
            const activeBatPlayers = getPlayingPlayersForTeam(match, batTeam);
            const bowlerPlayer = bowlTeam.players.find((p) => p.id === match.innings.bowlerId);
            const outPlayer = batTeam.players.find((p) => p.id === payload.outPlayerId);
            const info = formatWicketDismissal({
              wicketType: payload.wicketType,
              bowlerName: bowlerPlayer?.name || 'Bowler',
              fielderName: payload.fielderName
            });

            const nextTeamRuns = match.innings.runs + runs;
            const nextTeamWickets = Math.min(match.maxWickets || 10, match.innings.wickets + 1);
            const nextTeamLegalBalls = match.innings.legalBalls + 1;

            const autoResult = evaluateSecondInningsResult({
              inningsNumber: match.inningsNumber,
              targetRuns: match.targetRuns,
              maxOvers: match.maxOvers,
              maxWickets: match.maxWickets || 10,
              runs: nextTeamRuns,
              wickets: nextTeamWickets,
              legalBalls: nextTeamLegalBalls,
              batTeam,
              bowlTeam,
              superOverCount: match.superOverCount
            });

            setMatch((prev) => {
              if (!prev) return null;
              const inn = prev.innings;
              const strikerId = inn.strikerId;
              const nonStrikerId = inn.nonStrikerId;
              const bowlerId = inn.bowlerId;
              const resolvedOutId = payload.outPlayerId || strikerId;

              const curBatter = inn.batterStats[strikerId] || {
                playerId: strikerId,
                runs: 0,
                balls: 0,
                fours: 0,
                sixes: 0,
                isOut: false
              };
              const curBowler = inn.bowlerStats[bowlerId] || {
                playerId: bowlerId,
                balls: 0,
                runs: 0,
                wickets: 0,
                maidens: 0
              };

              const nextLegalBalls = inn.legalBalls + 1;
              const overCompleted = nextLegalBalls > 0 && nextLegalBalls % 6 === 0;
              let nextStriker = strikerId;
              let nextNonStriker = nonStrikerId;
              if (runs % 2 === 1) [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
              if (overCompleted) [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];

              const updatedBatters = {
                ...inn.batterStats,
                [strikerId]: {
                  ...curBatter,
                  runs: curBatter.runs + runs,
                  balls: curBatter.balls + 1,
                  isOut: resolvedOutId === strikerId ? true : curBatter.isOut,
                  dismissalText:
                    resolvedOutId === strikerId ? info.dismissalText : curBatter.dismissalText
                }
              };
              if (resolvedOutId !== strikerId) {
                const prevOut = updatedBatters[resolvedOutId] || {
                  playerId: resolvedOutId,
                  runs: 0,
                  balls: 0,
                  fours: 0,
                  sixes: 0,
                  isOut: false
                };
                updatedBatters[resolvedOutId] = {
                  ...prevOut,
                  isOut: true,
                  dismissalText: info.dismissalText
                };
              }

              const nextBat = activeBatPlayers.find(
                (p) =>
                  p.id !== strikerId &&
                  p.id !== nonStrikerId &&
                  p.id !== resolvedOutId &&
                  !updatedBatters[p.id]?.isOut
              );
              if (nextBat) {
                if (resolvedOutId === nextNonStriker) nextNonStriker = nextBat.id;
                else nextStriker = nextBat.id;
              }

              return {
                ...prev,
                phase: 'live',
                matchStatusText: autoResult ? autoResult.resultText.toUpperCase() : prev.matchStatusText,
                resultWinnerId: autoResult ? autoResult.winnerTeamId : prev.resultWinnerId,
                resultMessage: autoResult ? autoResult.resultText : prev.resultMessage,
                innings: {
                  ...inn,
                  runs: inn.runs + runs,
                  wickets: Math.min(prev.maxWickets || 10, inn.wickets + 1),
                  legalBalls: nextLegalBalls,
                  strikerId: nextStriker,
                  nonStrikerId: nextNonStriker,
                  recentBalls: [...inn.recentBalls.slice(-17), 'W'],
                  batterStats: updatedBatters,
                  bowlerStats: {
                    ...inn.bowlerStats,
                    [bowlerId]: {
                      ...curBowler,
                      balls: curBowler.balls + 1,
                      runs: curBowler.runs + (info.bowlerGetsWicket ? runs : 0),
                      wickets: curBowler.wickets + (info.bowlerGetsWicket ? 1 : 0)
                    }
                  },
                  history: [
                    ...inn.history,
                    {
                      label: 'W',
                      runsToTeam: runs,
                      runsToBatter: runs,
                      runsToBowler: info.bowlerGetsWicket ? runs : 0,
                      isLegalBall: true,
                      isWicket: true,
                      strikerId,
                      nonStrikerId,
                      bowlerId,
                      wasFour: false,
                      wasSix: false,
                      outPlayerId: resolvedOutId,
                      wicketType: payload.wicketType,
                      dismissalText: info.dismissalText,
                      creditedBowlerWicket: info.bowlerGetsWicket
                    }
                  ]
                }
              };
            });

            if (autoResult && !match.resultMessage) {
              const isTie = !autoResult.winnerTeamId;
              const stageResult = [
                match.matchStage,
                isTie ? 'Scores level — Super Over option ready' : autoResult.resultText
              ]
                .filter(Boolean)
                .join('  •  ');
              triggerBanner(
                isTie ? 'MATCH TIED!' : 'MATCH RESULT',
                stageResult,
                isTie ? '#f59e0b' : '#16a34a',
                'scorecard-swipe'
              );
            } else {
              triggerBanner(
                'WICKET!',
                `${outPlayer?.name || 'Batter'} • ${info.typeLabel} (${info.dismissalText})`,
                '#dc2626',
                'scorecard-swipe'
              );
            }
            setShowWicketModal(false);
          }}
        />
      )}
    </div>
  );
};

export default App;
