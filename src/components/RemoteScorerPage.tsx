import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Camera,
  Circle,
  LogOut,
  Megaphone,
  Mic,
  Palette,
  RefreshCw,
  Shield,
  Sparkles,
  Trophy,
  Upload,
  Volume2,
  Wifi,
  WifiOff
} from 'lucide-react';
import {
  createDefaultVisualConfig,
  createMatchFromTeams
} from '../presets/cricketDefaults';
import {
  CricketMatchState,
  CricketTournament,
  InningsSnapshot,
  OverlayConfig,
  ScoreboardVisualConfig,
  TournamentMatchRecord
} from '../types/cricket';
import { formatOvers } from '../utils/canvasScoreboard';
import { SoundCue } from '../utils/soundEffects';
import { SyncedStudioPayload, useStudioSync } from '../hooks/useStudioSync';
import { CricketScoringPanel } from './CricketScoringPanel';
import { TournamentManagerPanel } from './TournamentManagerPanel';
import { ScoreboardDesignPanel } from './ScoreboardDesignPanel';
import { MyTournamentsSection } from './MyTournamentsSection';

interface ActiveCameraRoom {
  roomId: string;
  hasCamera: boolean;
  isBroadcasting: boolean;
  scorerCount: number;
  label: string;
}

interface RemoteScorerPageProps {
  initialRoomId?: string;
  username: string;
  onBackToCameraStudio: () => void;
  onLogout: () => void;
}

type ScorerTab = 'score' | 'extras' | 'design' | 'teams' | 'tournaments';

export const RemoteScorerPage: React.FC<RemoteScorerPageProps> = ({
  initialRoomId,
  username,
  onBackToCameraStudio,
  onLogout
}) => {
  const [roomInput, setRoomInput] = useState(initialRoomId || '');
  const [connectedRoomId, setConnectedRoomId] = useState(initialRoomId || '');
  const [availableRooms, setAvailableRooms] = useState<ActiveCameraRoom[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);

  const [tournaments, setTournaments] = useState<CricketTournament[]>([]);
  const [activeTournamentId, setActiveTournamentId] = useState('');
  const [match, setMatch] = useState<CricketMatchState | null>(null);
  const [visual, setVisual] = useState<ScoreboardVisualConfig>(createDefaultVisualConfig);
  const [overlay, setOverlay] = useState<OverlayConfig>({
    showLiveBadge: true,
    liveBadgeText: 'LIVE',
    showViewerCount: true,
    showTicker: false,
    tickerText: '',
    showLowerThird: false,
    lowerThirdTitle: '',
    lowerThirdSubtitle: '',
    watermarkText: '',
    hudMode: 'auto',
    breakHeading: '',
    breakSubheading: '',
    showSquadCard: 'none',
    activeBanner: null
  });

  const [activeTab, setActiveTab] = useState<ScorerTab>('score');
  const [customBannerText, setCustomBannerText] = useState('INNINGS BREAK');
  const [customBannerSub, setCustomBannerSub] = useState('');

  const skipNextPushRef = useRef(false);

  const fetchActiveRooms = useCallback(() => {
    setLoadingRooms(true);
    fetch('/api/rooms', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data?.rooms)) {
          setAvailableRooms(data.rooms);
          if (!connectedRoomId && !roomInput && data.rooms.length === 1) {
            setRoomInput(data.rooms[0].roomId);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoadingRooms(false));
  }, [connectedRoomId, roomInput]);

  useEffect(() => {
    fetchActiveRooms();
    const id = window.setInterval(fetchActiveRooms, 5000);
    return () => window.clearInterval(id);
  }, [fetchActiveRooms]);

  const handleRemoteStateReceived = useCallback((remote: SyncedStudioPayload) => {
    skipNextPushRef.current = true;
    setTournaments(Array.isArray(remote.tournaments) ? remote.tournaments : []);
    setActiveTournamentId(remote.activeTournamentId || '');
    setMatch(remote.match || null);
    if (remote.visual) setVisual(remote.visual);
    if (remote.overlay) setOverlay(remote.overlay);
  }, []);

  const currentPayload = useMemo<SyncedStudioPayload>(
    () => ({
      tournaments,
      activeTournamentId,
      match,
      visual,
      overlay
    }),
    [tournaments, activeTournamentId, match, visual, overlay]
  );

  const { wsConnected, peerOnline, pushState, sendRemoteCommand } = useStudioSync({
    role: 'scorer',
    roomId: connectedRoomId,
    enabled: Boolean(connectedRoomId),
    state: currentPayload,
    onRemoteStateReceived: handleRemoteStateReceived
  });

  // Push any scorer changes immediately to the Camera device
  useEffect(() => {
    if (!connectedRoomId || !wsConnected) return;
    if (skipNextPushRef.current) {
      skipNextPushRef.current = false;
      return;
    }
    pushState(currentPayload);
  }, [connectedRoomId, wsConnected, currentPayload, pushState]);

  const activeTournament = useMemo(
    () => tournaments.find((t) => t.id === activeTournamentId) || tournaments[0] || null,
    [tournaments, activeTournamentId]
  );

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
      breakSubheading: stageAndTeams
    }));
    setActiveTab('teams');
    triggerBanner('MATCH RESULT', bannerSub, '#16a34a', 'scorecard-swipe');
  };

  const handleWatermarkFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setOverlay((p) => ({ ...p, watermarkDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="scorer-shell">
      <header className="studio-topbar">
        <div className="brand-block">
          <img src="/logo.png" alt="Bajrang Pro Cam" className="brand-logo-img" />
          <div>
            <div className="brand-title">REMOTE SCORER CONSOLE</div>
            <div className="brand-sub">Control Scoring &amp; Overlays from 2nd Device</div>
          </div>
          {connectedRoomId && (
            <span className={`status-pill ${peerOnline ? 'status-ok' : 'status-warn'}`}>
              {peerOnline ? <Wifi size={11} /> : <WifiOff size={11} />}{' '}
              {peerOnline ? `Camera Linked (${connectedRoomId})` : `Waiting Camera (${connectedRoomId})`}
            </span>
          )}
        </div>

        <div className="topbar-actions">
          <button className="btn btn-secondary btn-sm" onClick={onBackToCameraStudio}>
            <ArrowLeft size={14} /> Camera Mode
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={onLogout}
            title={`Signed in as ${username}`}
          >
            <LogOut size={14} /> Logout
          </button>
        </div>
      </header>

      {!connectedRoomId ? (
        <div className="scorer-connect-wrap">
          <div className="card card-accent scorer-connect-card">
            <div className="card-header">
              <span><Wifi size={14} /> Connect to Camera Device</span>
              <button
                className="btn btn-ghost btn-xs"
                onClick={fetchActiveRooms}
                disabled={loadingRooms}
              >
                <RefreshCw size={12} /> Refresh
              </button>
            </div>

            {availableRooms.length > 0 && (
              <div className="panel-stack" style={{ marginBottom: 12 }}>
                <div className="share-label">Active Camera Studios Detected:</div>
                {availableRooms.map((r) => (
                  <button
                    key={r.roomId}
                    className="btn btn-primary btn-sm"
                    style={{ justifyContent: 'space-between' }}
                    onClick={() => {
                      setRoomInput(r.roomId);
                      setConnectedRoomId(r.roomId);
                    }}
                  >
                    <span>
                      {r.label} ({r.roomId})
                    </span>
                    <span>Tap to Connect</span>
                  </button>
                ))}
              </div>
            )}

            <label className="field">
              <span>Or Enter Camera Room ID</span>
              <div className="inline-input-btn">
                <input
                  type="text"
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value)}
                  placeholder="e.g. cricket-a1b2"
                />
                <button
                  className="btn btn-primary btn-sm"
                  disabled={!roomInput.trim()}
                  onClick={() => setConnectedRoomId(roomInput.trim())}
                >
                  Connect
                </button>
              </div>
            </label>
            <p className="muted-note mt-sm">
              Open <strong>Live Studio</strong> on your Camera Phone first, then connect here from your 2nd phone to control runs, wickets, batters, bowlers, banners, and tournaments live.
            </p>
          </div>
        </div>
      ) : (
        <div className="scorer-main">
          {/* Compact Live Strip + Remote Camera Buttons */}
          <div className="quick-bar scorer-topbar-strip">
            {match && batTeam ? (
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
            ) : (
              <span className="muted-note">Connected to {connectedRoomId}</span>
            )}

            <div className="quick-center">
              <button
                className="btn btn-secondary btn-xs"
                onClick={() => sendRemoteCommand('toggle-record')}
                title="Start/Stop Recording on Camera Device"
              >
                <Circle size={12} className="rec-dot" /> Remote Rec
              </button>
              <button
                className="btn btn-secondary btn-xs"
                onClick={() => sendRemoteCommand('toggle-mic')}
                title="Mute/Unmute Camera Mic"
              >
                <Mic size={12} /> Mic
              </button>
              <button
                className="btn btn-secondary btn-xs"
                onClick={() => sendRemoteCommand('snapshot')}
                title="Take Photo Snapshot on Camera"
              >
                <Camera size={12} /> Snap
              </button>
              <button
                className="btn btn-ghost btn-xs"
                onClick={() => setConnectedRoomId('')}
              >
                Switch Room
              </button>
            </div>
          </div>

          {/* Mobile-Friendly Tabs */}
          <nav className="dock-tabs dock-tabs-5 scorer-tabs">
            <button
              className={`dock-tab ${activeTab === 'score' ? 'dock-tab-active' : ''}`}
              onClick={() => setActiveTab('score')}
            >
              <Trophy size={14} /> Score
            </button>
            <button
              className={`dock-tab ${activeTab === 'extras' ? 'dock-tab-active' : ''}`}
              onClick={() => setActiveTab('extras')}
            >
              <Sparkles size={14} /> Extras
            </button>
            <button
              className={`dock-tab ${activeTab === 'design' ? 'dock-tab-active' : ''}`}
              onClick={() => setActiveTab('design')}
            >
              <Palette size={14} /> Design
            </button>
            <button
              className={`dock-tab ${activeTab === 'teams' ? 'dock-tab-active' : ''}`}
              onClick={() => setActiveTab('teams')}
            >
              <Shield size={14} /> Teams
            </button>
            <button
              className={`dock-tab ${activeTab === 'tournaments' ? 'dock-tab-active' : ''}`}
              onClick={() => setActiveTab('tournaments')}
            >
              <BarChart3 size={14} /> Stats
            </button>
          </nav>

          <div className="scorer-content">
            {activeTab === 'score' && (
              <CricketScoringPanel
                match={match}
                teamA={teamA}
                teamB={teamB}
                overlay={overlay}
                setOverlay={setOverlay}
                onUpdateMatch={(updater) => setMatch((prev) => (prev ? updater(prev) : null))}
                onFinishMatch={handleFinishMatch}
                onGoToTeams={() => setActiveTab('teams')}
                onTriggerBanner={triggerBanner}
                onTriggerSfx={(cue: SoundCue) => sendRemoteCommand('trigger-sfx', cue)}
              />
            )}

            {activeTab === 'extras' && (
              <div className="panel-stack">
                <div className="card">
                  <div className="card-header">
                    <span><Sparkles size={14} /> Banners &amp; Soundboard</span>
                  </div>
                  <div className="chip-grid">
                    <button
                      className="btn btn-primary btn-xs"
                      onClick={() =>
                        triggerBanner(
                          'FOUR!',
                          `${batTeam ? batTeam.name : 'Great'} boundary!`,
                          '#0284c7',
                          'scorecard-swipe'
                        )
                      }
                    >
                      FOUR!
                    </button>
                    <button
                      className="btn btn-primary btn-xs"
                      onClick={() =>
                        triggerBanner('MAXIMUM SIX!', 'Into the crowd!', '#16a34a', 'scorecard-swipe')
                      }
                    >
                      SIX!
                    </button>
                    <button
                      className="btn btn-danger btn-xs"
                      onClick={() =>
                        triggerBanner(
                          'WICKET!',
                          `${bowlTeam ? bowlTeam.name : 'Bowling team'} strikes!`,
                          '#dc2626',
                          'scorecard-swipe'
                        )
                      }
                    >
                      WICKET!
                    </button>
                    <button
                      className="btn btn-warning btn-xs"
                      onClick={() =>
                        triggerBanner(
                          'DRINKS BREAK',
                          batTeam && bowlTeam ? `${batTeam.shortName} vs ${bowlTeam.shortName}` : 'Official Break',
                          '#d97706'
                        )
                      }
                    >
                      DRINKS
                    </button>
                  </div>

                  <div className="row-2 mt-sm">
                    <input
                      type="text"
                      value={customBannerText}
                      onChange={(e) => setCustomBannerText(e.target.value)}
                      placeholder="Banner Headline"
                    />
                    <div className="inline-input-btn">
                      <input
                        type="text"
                        value={customBannerSub}
                        onChange={(e) => setCustomBannerSub(e.target.value)}
                        placeholder="Subtitle"
                      />
                      <button
                        className="btn btn-primary btn-xs"
                        onClick={() => triggerBanner(customBannerText, customBannerSub, '#f97316')}
                      >
                        Show
                      </button>
                    </div>
                  </div>

                  <div className="sfx-bar mt-sm">
                    <span><Volume2 size={13} /> Camera SFX:</span>
                    <button className="btn btn-ghost btn-xs" onClick={() => sendRemoteCommand('trigger-sfx', 'whistle')}>Whistle</button>
                    <button className="btn btn-ghost btn-xs" onClick={() => sendRemoteCommand('trigger-sfx', 'horn')}>Stadium Horn</button>
                    <button className="btn btn-ghost btn-xs" onClick={() => sendRemoteCommand('trigger-sfx', 'buzzer')}>Buzzer</button>
                    <button className="btn btn-ghost btn-xs" onClick={() => sendRemoteCommand('trigger-sfx', 'chime')}>Chime</button>
                  </div>
                </div>

                <div className="card">
                  <div className="card-header">
                    <span>Break / Idle Score HUD</span>
                    <button
                      className={`btn btn-xs ${overlay.hudMode === 'break' ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() =>
                        setOverlay((p) => ({
                          ...p,
                          hudMode: p.hudMode === 'break' ? 'auto' : 'break'
                        }))
                      }
                    >
                      {overlay.hudMode === 'break' ? 'Break HUD On' : 'Auto (Break when idle)'}
                    </button>
                  </div>
                  <div className="row-2">
                    <label className="field">
                      <span>Main Heading</span>
                      <input
                        type="text"
                        value={overlay.breakHeading || ''}
                        onChange={(e) => setOverlay((p) => ({ ...p, breakHeading: e.target.value }))}
                        placeholder="e.g. NEXT MATCH COMING SOON"
                      />
                    </label>
                    <label className="field">
                      <span>Subheading</span>
                      <input
                        type="text"
                        value={overlay.breakSubheading || ''}
                        onChange={(e) => setOverlay((p) => ({ ...p, breakSubheading: e.target.value }))}
                        placeholder="e.g. Match 2 starts at 4:00 PM"
                      />
                    </label>
                  </div>
                </div>

                <div className="card">
                  <div className="card-header">
                    <span><Megaphone size={14} /> Lower-Third, Ticker &amp; Watermark</span>
                  </div>
                  <div className="toggle-row">
                    <label className="toggle-inline">
                      <input
                        type="checkbox"
                        checked={overlay.showLowerThird}
                        onChange={(e) => setOverlay((p) => ({ ...p, showLowerThird: e.target.checked }))}
                      />
                      Show Lower-Third Card
                    </label>
                    <label className="toggle-inline">
                      <input
                        type="checkbox"
                        checked={overlay.showTicker}
                        onChange={(e) => setOverlay((p) => ({ ...p, showTicker: e.target.checked }))}
                      />
                      Scrolling Ticker
                    </label>
                  </div>

                  <div className="row-2 mt-sm">
                    <label className="field">
                      <span>Lower-Third Title</span>
                      <input
                        type="text"
                        value={overlay.lowerThirdTitle}
                        onChange={(e) => setOverlay((p) => ({ ...p, lowerThirdTitle: e.target.value }))}
                      />
                    </label>
                    <label className="field">
                      <span>Lower-Third Subtitle</span>
                      <input
                        type="text"
                        value={overlay.lowerThirdSubtitle}
                        onChange={(e) => setOverlay((p) => ({ ...p, lowerThirdSubtitle: e.target.value }))}
                      />
                    </label>
                  </div>

                  <label className="field mt-sm">
                    <span>Ticker Text</span>
                    <input
                      type="text"
                      value={overlay.tickerText}
                      onChange={(e) => setOverlay((p) => ({ ...p, tickerText: e.target.value }))}
                    />
                  </label>

                  <div className="row-2 mt-sm">
                    <label className="field">
                      <span>Channel Watermark Text</span>
                      <input
                        type="text"
                        value={overlay.watermarkText}
                        onChange={(e) => setOverlay((p) => ({ ...p, watermarkText: e.target.value }))}
                      />
                    </label>
                    <div className="field">
                      <span>Watermark Logo (PNG)</span>
                      <div className="logo-upload-row">
                        <label className="btn btn-secondary btn-xs upload-btn">
                          <Upload size={12} /> Upload Logo
                          <input
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(e) => handleWatermarkFile(e.target.files?.[0])}
                          />
                        </label>
                        {overlay.watermarkDataUrl && (
                          <button
                            className="btn btn-ghost btn-xs"
                            onClick={() => setOverlay((p) => ({ ...p, watermarkDataUrl: undefined }))}
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'design' && (
              <ScoreboardDesignPanel visual={visual} onChange={setVisual} />
            )}

            {activeTab === 'teams' && (
              <TournamentManagerPanel
                tournaments={tournaments}
                activeTournament={activeTournament}
                activeMatchTeamAId={teamA?.id || ''}
                activeMatchTeamBId={teamB?.id || ''}
                onSelectTournament={(id) => setActiveTournamentId(id)}
                onCreateTournament={(t) => {
                  setTournaments((prev) => [t, ...prev]);
                  setActiveTournamentId(t.id);
                  setMatch(null);
                }}
                onUpdateTournament={(updated) =>
                  setTournaments((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
                }
                onDeleteTournament={(id) => {
                  const next = tournaments.filter((t) => t.id !== id);
                  setTournaments(next);
                  setActiveTournamentId(next[0]?.id || '');
                  setMatch(null);
                }}
                onClearAllData={() => {
                  setTournaments([]);
                  setActiveTournamentId('');
                  setMatch(null);
                }}
                onPreviewUpcomingMatch={(info) => {
                  setOverlay((prev) => ({
                    ...prev,
                    hudMode: 'break',
                    breakHeading: `${info.teamAName} VS ${info.teamBName}`,
                    breakSubheading: `${info.tournamentName}  •  ${info.matchStage}  •  ${info.maxOvers} Overs`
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
                  setOverlay((p) => ({ ...p, hudMode: 'auto' }));
                  setActiveTab('score');
                }}
              />
            )}

            {activeTab === 'tournaments' && (
              <MyTournamentsSection
                tournaments={tournaments}
                activeMatch={match}
                onSelectTournamentForStudio={(id) => {
                  setActiveTournamentId(id);
                  setActiveTab('teams');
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
                onDeleteMatchRecord={(tournamentId, matchId) =>
                  setTournaments((prev) =>
                    prev.map((t) =>
                      t.id === tournamentId
                        ? { ...t, matches: (t.matches || []).filter((m) => m.id !== matchId) }
                        : t
                    )
                  )
                }
                onBackToStudio={() => setActiveTab('score')}
                onGoToCreateTournament={() => setActiveTab('teams')}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
