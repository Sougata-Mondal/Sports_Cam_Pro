import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Edit3,
  Plus,
  Shield,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
  Users
} from 'lucide-react';
import {
  CricketFormat,
  CricketPlayer,
  CricketTeam,
  CricketTemplate,
  CricketTournament,
  PlayerRole,
  RoundRobinCount,
  ScoreboardTheme,
  TournamentStructure
} from '../types/cricket';
import {
  getEliminatedTeamIds,
  HUD_TEMPLATE_OPTIONS,
  HUD_THEME_OPTIONS,
  makeId
} from '../presets/cricketDefaults';

interface TournamentManagerPanelProps {
  tournaments: CricketTournament[];
  activeTournament: CricketTournament | null;
  activeMatchTeamAId: string;
  activeMatchTeamBId: string;
  onSelectTournament: (tournamentId: string) => void;
  onCreateTournament: (t: CricketTournament) => void;
  onUpdateTournament: (t: CricketTournament) => void;
  onDeleteTournament: (tournamentId: string) => void;
  onClearAllData: () => void;
  onShowBreakHud?: () => void;
  onStartMatch: (params: {
    teamAId: string;
    teamBId: string;
    tossWinnerId: string;
    tossDecision: 'bat' | 'bowl';
    matchStage: string;
    maxOvers: number;
    venue: string;
    playingTeamAIds: string[];
    playingTeamBIds: string[];
  }) => void;
  onPreviewUpcomingMatch?: (params: {
    teamA: CricketTeam;
    teamB: CricketTeam;
    teamAName: string;
    teamBName: string;
    matchStage: string;
    maxOvers: number;
    tournamentName: string;
    venue: string;
  }) => void;
}

const FORMAT_OVERS: Record<CricketFormat, number> = {
  T10: 10,
  T20: 20,
  ODI: 50,
  CUSTOM: 0
};

const KNOCKOUT_TEAM_COUNTS = [8, 16];
const LEAGUE_TEAM_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8];
const PLAYER_COUNT_OPTIONS = [7, 8, 9, 10, 11];

const LEAGUE_MATCH_TYPES = [
  'League Match',
  'Qualifier 1',
  'Eliminator',
  'Qualifier 2',
  'Final'
];

const KNOCKOUT_MATCH_TYPES = [
  'Quarter Final 1',
  'Quarter Final 2',
  'Quarter Final 3',
  'Quarter Final 4',
  'Semi Final 1',
  'Semi Final 2',
  'Final',
  'Knockout Match'
];

const FRIENDLY_MATCH_TYPES = ['Friendly Match', 'Practice Match', 'Exhibition Match'];

function getMatchTypesForStructure(structure: TournamentStructure): string[] {
  if (structure === 'friendly') return FRIENDLY_MATCH_TYPES;
  if (structure === 'knockout') return KNOCKOUT_MATCH_TYPES;
  return LEAGUE_MATCH_TYPES;
}

function readLogoFile(file: File | undefined, cb: (dataUrl: string) => void) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string') cb(reader.result);
  };
  reader.readAsDataURL(file);
}

export const TournamentManagerPanel: React.FC<TournamentManagerPanelProps> = ({
  tournaments,
  activeTournament,
  activeMatchTeamAId,
  activeMatchTeamBId,
  onSelectTournament,
  onCreateTournament,
  onUpdateTournament,
  onDeleteTournament,
  onClearAllData,
  onShowBreakHud,
  onStartMatch,
  onPreviewUpcomingMatch
}) => {
  const [creatingTournament, setCreatingTournament] = useState(!activeTournament);
  const [createMode, setCreateMode] = useState<'quick' | 'tournament'>('quick');
  const [newTourName, setNewTourName] = useState('');
  const [newTourFormat, setNewTourFormat] = useState<CricketFormat>('T20');
  const [newTourStructure, setNewTourStructure] = useState<TournamentStructure>('league');
  const [newTourRoundRobin, setNewTourRoundRobin] = useState<RoundRobinCount>(1);
  const [newTourMaxTeams, setNewTourMaxTeams] = useState<number>(4);
  const [newTourPlayersPerTeam, setNewTourPlayersPerTeam] = useState<number>(11);
  const [newTourOvers, setNewTourOvers] = useState(20);
  const [newTourVenue, setNewTourVenue] = useState('');
  const [newTourHudTheme, setNewTourHudTheme] = useState<ScoreboardTheme>('broadcast-dark');
  const [newTourHudTemplate, setNewTourHudTemplate] = useState<CricketTemplate>('tv-strip');

  const [addingTeam, setAddingTeam] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamShort, setNewTeamShort] = useState('');
  const [newTeamPrimary, setNewTeamPrimary] = useState('#0284c7');
  const [newTeamSecondary, setNewTeamSecondary] = useState('#38bdf8');
  const [newTeamLogo, setNewTeamLogo] = useState<string | undefined>(undefined);

  const [editingTeamId, setEditingTeamId] = useState<string>(
    activeTournament?.teams[0]?.id || ''
  );
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerRole, setNewPlayerRole] = useState<PlayerRole>('BAT');
  const [bulkPlayersText, setBulkPlayersText] = useState('');
  const [showBulkAdd, setShowBulkAdd] = useState(false);

  const [matchTeamAId, setMatchTeamAId] = useState(
    activeMatchTeamAId || activeTournament?.teams[0]?.id || ''
  );
  const [matchTeamBId, setMatchTeamBId] = useState(
    activeMatchTeamBId || activeTournament?.teams[1]?.id || ''
  );
  const [tossWinnerId, setTossWinnerId] = useState(
    activeMatchTeamAId || activeTournament?.teams[0]?.id || ''
  );
  const [tossDecision, setTossDecision] = useState<'bat' | 'bowl'>('bat');
  const [matchStage, setMatchStage] = useState(
    activeTournament?.structure === 'knockout' ? 'Quarter Final 1' : 'League Match'
  );
  const [matchOversMode, setMatchOversMode] = useState<'DEFAULT' | CricketFormat>('DEFAULT');
  const [matchOvers, setMatchOvers] = useState(activeTournament?.oversPerInnings ?? 20);

  // Pre-match Same Playing vs Substitute state
  const [lineupModeA, setLineupModeA] = useState<'same' | 'substitute'>('same');
  const [lineupModeB, setLineupModeB] = useState<'same' | 'substitute'>('same');
  const [playingIdsA, setPlayingIdsA] = useState<string[]>([]);
  const [playingIdsB, setPlayingIdsB] = useState<string[]>([]);
  const [subNameA, setSubNameA] = useState('');
  const [subRoleA, setSubRoleA] = useState<PlayerRole>('BAT');
  const [subNameB, setSubNameB] = useState('');
  const [subRoleB, setSubRoleB] = useState<PlayerRole>('BAT');

  const selectedTeam =
    activeTournament?.teams.find((t) => t.id === editingTeamId) ||
    activeTournament?.teams[0] ||
    null;

  const activeStructure: TournamentStructure = activeTournament?.structure || 'league';
  const maxTeamsAllowed =
    activeStructure === 'friendly'
      ? 2
      : activeTournament?.maxTeams || (activeStructure === 'knockout' ? 8 : 8);
  const maxPlayersAllowed = activeTournament?.playersPerTeam || 11;
  const isTeamLimitReached = Boolean(
    activeTournament && activeTournament.teams.length >= maxTeamsAllowed
  );
  const isSquadFull = Boolean(
    selectedTeam && selectedTeam.players.length >= maxPlayersAllowed
  );
  const matchTypeOptions = getMatchTypesForStructure(activeStructure);

  const eliminatedSet = useMemo(
    () => getEliminatedTeamIds(activeTournament),
    [activeTournament]
  );

  const activeBracketTeams = useMemo(() => {
    if (!activeTournament) return [];
    if (activeStructure !== 'knockout') return activeTournament.teams;
    return activeTournament.teams.filter((t) => !eliminatedSet.has(t.id));
  }, [activeTournament, activeStructure, eliminatedSet]);

  const matchTeamAObj = useMemo(
    () => activeTournament?.teams.find((t) => t.id === matchTeamAId) || null,
    [activeTournament, matchTeamAId]
  );
  const matchTeamBObj = useMemo(
    () => activeTournament?.teams.find((t) => t.id === matchTeamBId) || null,
    [activeTournament, matchTeamBId]
  );

  const hasTeamPlayedBefore = (teamId: string, team: CricketTeam | null) => {
    if (!activeTournament || !team) return false;
    if ((team.lastPlayingIds?.length || 0) > 0) return true;
    return (activeTournament.matches || []).some(
      (m) => m.teamAId === teamId || m.teamBId === teamId
    );
  };

  const teamAPlayedBefore = hasTeamPlayedBefore(matchTeamAId, matchTeamAObj);
  const teamBPlayedBefore = hasTeamPlayedBefore(matchTeamBId, matchTeamBObj);

  const computeDefaultPlayingIds = (team: CricketTeam | null): string[] => {
    if (!team) return [];
    if (team.lastPlayingIds && team.lastPlayingIds.length > 0) {
      const valid = team.lastPlayingIds.filter((id) =>
        team.players.some((p) => p.id === id)
      );
      if (valid.length > 0) return valid.slice(0, maxPlayersAllowed);
    }
    return team.players.slice(0, maxPlayersAllowed).map((p) => p.id);
  };

  useEffect(() => {
    setLineupModeA('same');
    setPlayingIdsA(computeDefaultPlayingIds(matchTeamAObj));
  }, [matchTeamAId, activeTournament?.id, maxPlayersAllowed]);

  useEffect(() => {
    setLineupModeB('same');
    setPlayingIdsB(computeDefaultPlayingIds(matchTeamBObj));
  }, [matchTeamBId, activeTournament?.id, maxPlayersAllowed]);

  useEffect(() => {
    if (!activeTournament) return;
    if (matchOversMode === 'DEFAULT') {
      setMatchOvers(activeTournament.oversPerInnings);
    }
  }, [activeTournament?.id, activeTournament?.oversPerInnings, matchOversMode]);

  useEffect(() => {
    if (!activeTournament) return;
    const validOptions = getMatchTypesForStructure(activeTournament.structure || 'league');
    if (!validOptions.includes(matchStage)) {
      setMatchStage(validOptions[0]);
    }
  }, [activeTournament?.id, activeTournament?.structure, matchStage]);

  useEffect(() => {
    if (!activeTournament) {
      setCreatingTournament(true);
      setEditingTeamId('');
      setMatchTeamAId('');
      setMatchTeamBId('');
      setTossWinnerId('');
      return;
    }

    const teams = activeTournament.teams;
    if (!teams.some((t) => t.id === editingTeamId)) {
      setEditingTeamId(teams[0]?.id || '');
    }

    const selectable =
      activeTournament.structure === 'knockout'
        ? teams.filter((t) => !eliminatedSet.has(t.id))
        : teams;

    if (!selectable.some((t) => t.id === matchTeamAId)) {
      setMatchTeamAId(selectable[0]?.id || '');
    }
    if (!selectable.some((t) => t.id === matchTeamBId) || matchTeamBId === matchTeamAId) {
      const nextA = selectable.some((x) => x.id === matchTeamAId)
        ? matchTeamAId
        : selectable[0]?.id;
      const other = selectable.find((t) => t.id !== nextA);
      setMatchTeamBId(other?.id || selectable[1]?.id || selectable[0]?.id || '');
    }
    if (tossWinnerId && !selectable.some((t) => t.id === tossWinnerId)) {
      setTossWinnerId(selectable[0]?.id || '');
    }
  }, [activeTournament, editingTeamId, matchTeamAId, matchTeamBId, tossWinnerId, eliminatedSet]);

  const handleCreateTournament = () => {
    const isQuick = createMode === 'quick';
    const name = isQuick ? newTourName.trim() || 'Friendly Match' : newTourName.trim();
    if (!name) return;
    const resolvedStructure: TournamentStructure = isQuick ? 'friendly' : newTourStructure;
    const created: CricketTournament = {
      id: makeId('tour'),
      name,
      format: newTourFormat,
      structure: resolvedStructure,
      roundRobinCount: resolvedStructure === 'league' ? newTourRoundRobin : undefined,
      maxTeams: isQuick ? 2 : newTourMaxTeams,
      playersPerTeam: newTourPlayersPerTeam,
      eliminatedTeamIds: [],
      oversPerInnings: Math.max(0, newTourOvers),
      venue: newTourVenue.trim(),
      hudTheme: newTourHudTheme,
      hudTemplate: newTourHudTemplate,
      teams: [],
      createdAt: new Date().toISOString()
    };
    onCreateTournament(created);
    setCreatingTournament(false);
    setAddingTeam(true);
    setNewTourName('');
    setNewTourVenue('');
    setNewTourHudTheme('broadcast-dark');
    setNewTourHudTemplate('tv-strip');
  };

  const updateTeam = (teamId: string, updater: (team: CricketTeam) => CricketTeam) => {
    if (!activeTournament) return;
    onUpdateTournament({
      ...activeTournament,
      teams: activeTournament.teams.map((t) => (t.id === teamId ? updater(t) : t))
    });
  };

  const handleCreateTeam = () => {
    if (!activeTournament || !newTeamName.trim()) return;
    if (activeTournament.teams.length >= maxTeamsAllowed) return;
    const cleanName = newTeamName.trim();
    const fallbackShort = cleanName
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 3)
      .toUpperCase() || 'TM';
    const createdTeam: CricketTeam = {
      id: makeId('team'),
      name: cleanName,
      shortName: (newTeamShort.trim() || fallbackShort).toUpperCase().slice(0, 4),
      primaryColor: newTeamPrimary,
      secondaryColor: newTeamSecondary,
      logoDataUrl: newTeamLogo,
      players: []
    };
    const nextTeams = [...activeTournament.teams, createdTeam];
    onUpdateTournament({
      ...activeTournament,
      teams: nextTeams
    });
    setEditingTeamId(createdTeam.id);
    if (nextTeams.length === 1) {
      setMatchTeamAId(createdTeam.id);
      setTossWinnerId(createdTeam.id);
    } else if (nextTeams.length === 2) {
      setMatchTeamBId(createdTeam.id);
    }
    setNewTeamName('');
    setNewTeamShort('');
    setNewTeamLogo(undefined);
    setAddingTeam(false);
  };

  const handleDeleteTeam = (teamId: string) => {
    if (!activeTournament) return;
    const remaining = activeTournament.teams.filter((t) => t.id !== teamId);
    onUpdateTournament({ ...activeTournament, teams: remaining });
    if (editingTeamId === teamId) setEditingTeamId(remaining[0]?.id || '');
    if (matchTeamAId === teamId) setMatchTeamAId(remaining[0]?.id || '');
    if (matchTeamBId === teamId) setMatchTeamBId(remaining[1]?.id || remaining[0]?.id || '');
  };

  const handleAddPlayer = () => {
    if (!selectedTeam || !newPlayerName.trim()) return;
    if (selectedTeam.players.length >= maxPlayersAllowed) return;
    const player: CricketPlayer = {
      id: makeId('p'),
      name: newPlayerName.trim(),
      role: newPlayerRole
    };
    updateTeam(selectedTeam.id, (t) => ({
      ...t,
      players: [...t.players, player]
    }));
    setNewPlayerName('');
  };

  const handleBulkAddPlayers = () => {
    if (!selectedTeam || !bulkPlayersText.trim()) return;
    const remaining = Math.max(0, maxPlayersAllowed - selectedTeam.players.length);
    if (remaining === 0) return;
    const names = bulkPlayersText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, remaining);
    if (names.length === 0) return;

    const added: CricketPlayer[] = names.map((name) => ({
      id: makeId('p'),
      name,
      role: 'BAT'
    }));
    updateTeam(selectedTeam.id, (t) => ({
      ...t,
      players: [...t.players, ...added]
    }));
    setBulkPlayersText('');
    setShowBulkAdd(false);
  };

  const handleToggleMatchPlayer = (
    side: 'A' | 'B',
    playerId: string
  ) => {
    const setter = side === 'A' ? setPlayingIdsA : setPlayingIdsB;
    setter((prev) => {
      if (prev.includes(playerId)) {
        return prev.filter((id) => id !== playerId);
      }
      if (prev.length >= maxPlayersAllowed) {
        return prev;
      }
      return [...prev, playerId];
    });
  };

  const handleAddSubstitute = (side: 'A' | 'B') => {
    const team = side === 'A' ? matchTeamAObj : matchTeamBObj;
    const name = (side === 'A' ? subNameA : subNameB).trim();
    const role = side === 'A' ? subRoleA : subRoleB;
    if (!team || !name) return;

    const newSub: CricketPlayer = {
      id: makeId('p'),
      name,
      role
    };

    // Append substitute to permanent DB roster without deleting any previous player
    updateTeam(team.id, (t) => ({
      ...t,
      players: [...t.players, newSub]
    }));

    const setter = side === 'A' ? setPlayingIdsA : setPlayingIdsB;
    setter((prev) => (prev.length < maxPlayersAllowed ? [...prev, newSub.id] : prev));

    if (side === 'A') setSubNameA('');
    else setSubNameB('');
  };

  return (
    <div className="panel-stack">
      {/* 1. Tournament Selector & Creator */}
      <div className="card card-accent">
        <div className="card-header">
          <span>
            <Trophy size={14} />{' '}
            {creatingTournament || !activeTournament
              ? createMode === 'quick'
                ? 'Quick Match (2 Teams)'
                : 'Custom Tournament'
              : activeStructure === 'friendly'
              ? 'Quick Match (Friendly)'
              : 'Custom Tournament'}
          </span>
          {activeTournament && (
            <button
              className="btn btn-primary btn-xs"
              onClick={() => setCreatingTournament((c) => !c)}
            >
              <Plus size={12} /> {creatingTournament ? 'Cancel' : 'New Match / Tournament'}
            </button>
          )}
        </div>

        {creatingTournament || !activeTournament ? (
          <div className="panel-stack">
            <div className="row-2">
              <button
                type="button"
                className={`btn btn-sm ${
                  createMode === 'quick' ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => setCreateMode('quick')}
              >
                Quick Match (2 Teams)
              </button>
              <button
                type="button"
                className={`btn btn-sm ${
                  createMode === 'tournament' ? 'btn-primary' : 'btn-secondary'
                }`}
                onClick={() => setCreateMode('tournament')}
              >
                Tournament
              </button>
            </div>

            {createMode === 'quick' ? (
              <>
                <div className="row-2">
                  <label className="field">
                    <span>Match Title (Optional)</span>
                    <input
                      type="text"
                      value={newTourName}
                      onChange={(e) => setNewTourName(e.target.value)}
                      placeholder="Friendly Match"
                    />
                  </label>
                  <label className="field">
                    <span>Players Per Team</span>
                    <select
                      value={newTourPlayersPerTeam}
                      onChange={(e) => setNewTourPlayersPerTeam(Number(e.target.value))}
                    >
                      {PLAYER_COUNT_OPTIONS.map((n) => (
                        <option key={n} value={n}>
                          {n} Players
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="row-3">
                  <label className="field">
                    <span>Format</span>
                    <select
                      value={newTourFormat}
                      onChange={(e) => {
                        const fmt = e.target.value as CricketFormat;
                        setNewTourFormat(fmt);
                        setNewTourOvers(FORMAT_OVERS[fmt]);
                      }}
                    >
                      <option value="T10">T10 (10 Ov)</option>
                      <option value="T20">T20 (20 Ov)</option>
                      <option value="ODI">ODI (50 Ov)</option>
                      <option value="CUSTOM">Custom</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Overs</span>
                    <input
                      type="number"
                      min={0}
                      max={90}
                      value={newTourOvers}
                      onChange={(e) => setNewTourOvers(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>
                  <label className="field">
                    <span>Venue</span>
                    <input
                      type="text"
                      value={newTourVenue}
                      onChange={(e) => setNewTourVenue(e.target.value)}
                      placeholder="Ground name"
                    />
                  </label>
                </div>
                <p className="muted-note">
                  Friendly 2-team quick match — no league/knockout bracket or points table required.
                </p>
              </>
            ) : (
              <>
                <label className="field">
                  <span>Tournament Name</span>
                  <input
                    type="text"
                    value={newTourName}
                    onChange={(e) => setNewTourName(e.target.value)}
                    placeholder="Enter tournament name..."
                  />
                </label>
                <div className="row-2">
                  <label className="field">
                    <span>Tournament Type</span>
                    <select
                      value={newTourStructure}
                      onChange={(e) => {
                        const st = e.target.value as TournamentStructure;
                        setNewTourStructure(st);
                        if (st === 'knockout') {
                          if (!KNOCKOUT_TEAM_COUNTS.includes(newTourMaxTeams)) {
                            setNewTourMaxTeams(8);
                          }
                        } else {
                          if (!LEAGUE_TEAM_COUNTS.includes(newTourMaxTeams)) {
                            setNewTourMaxTeams(4);
                          }
                        }
                      }}
                    >
                      <option value="league">League (Round Robin)</option>
                      <option value="knockout">Knockout (Loser Eliminated)</option>
                    </select>
                  </label>
                  {newTourStructure === 'league' ? (
                    <label className="field">
                      <span>Round Robin (Times)</span>
                      <select
                        value={newTourRoundRobin}
                        onChange={(e) =>
                          setNewTourRoundRobin(Number(e.target.value) as RoundRobinCount)
                        }
                      >
                        <option value={1}>1 Time (Single)</option>
                        <option value={2}>2 Times (Double)</option>
                      </select>
                    </label>
                  ) : (
                    <div className="field" style={{ justifyContent: 'flex-end' }}>
                      <span className="muted-note">
                        Losing team in each match is knocked out automatically.
                      </span>
                    </div>
                  )}
                </div>
                <div className="row-2">
                  <label className="field">
                    <span>Total Teams</span>
                    <select
                      value={newTourMaxTeams}
                      onChange={(e) => setNewTourMaxTeams(Number(e.target.value))}
                    >
                      {(newTourStructure === 'knockout'
                        ? KNOCKOUT_TEAM_COUNTS
                        : LEAGUE_TEAM_COUNTS
                      ).map((n) => (
                        <option key={n} value={n}>
                          {n} {n === 1 ? 'Team' : 'Teams'}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Players Per Team</span>
                    <select
                      value={newTourPlayersPerTeam}
                      onChange={(e) => setNewTourPlayersPerTeam(Number(e.target.value))}
                    >
                      {PLAYER_COUNT_OPTIONS.map((n) => (
                        <option key={n} value={n}>
                          {n} Players
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="row-3">
                  <label className="field">
                    <span>Format</span>
                    <select
                      value={newTourFormat}
                      onChange={(e) => {
                        const fmt = e.target.value as CricketFormat;
                        setNewTourFormat(fmt);
                        setNewTourOvers(FORMAT_OVERS[fmt]);
                      }}
                    >
                      <option value="T10">T10 (10 Ov)</option>
                      <option value="T20">T20 (20 Ov)</option>
                      <option value="ODI">ODI (50 Ov)</option>
                      <option value="CUSTOM">Custom</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Overs</span>
                    <input
                      type="number"
                      min={0}
                      max={90}
                      value={newTourOvers}
                      onChange={(e) => setNewTourOvers(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </label>
                  <label className="field">
                    <span>Venue</span>
                    <input
                      type="text"
                      value={newTourVenue}
                      onChange={(e) => setNewTourVenue(e.target.value)}
                      placeholder="Ground name"
                    />
                  </label>
                </div>
              </>
            )}
            <div className="field">
              <span>Match Score HUD Theme (Used in Every Match)</span>
              <div className="hud-theme-grid">
                {HUD_THEME_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`hud-theme-pill ${
                      newTourHudTheme === t.id ? 'hud-theme-pill-active' : ''
                    }`}
                    onClick={() => setNewTourHudTheme(t.id)}
                  >
                    <span
                      className="hud-swatch"
                      style={{
                        background: t.bgPreview,
                        borderColor: t.accentColor
                      }}
                    >
                      <span className="hud-swatch-dot" style={{ background: t.accentColor }} />
                    </span>
                    <span className="hud-theme-label">{t.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <label className="field">
              <span>Score HUD Layout</span>
              <select
                value={newTourHudTemplate}
                onChange={(e) => setNewTourHudTemplate(e.target.value as CricketTemplate)}
              >
                {HUD_TEMPLATE_OPTIONS.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="btn btn-primary btn-sm"
              disabled={createMode === 'tournament' && !newTourName.trim()}
              onClick={handleCreateTournament}
            >
              <CheckCircle2 size={14} />{' '}
              {createMode === 'quick' ? 'Create Quick Match' : 'Create Tournament'}
            </button>
          </div>
        ) : (
          <>
            <div className="row-2">
              <label className="field">
                <span>Active Tournament</span>
                <select
                  value={activeTournament.id}
                  onChange={(e) => {
                    onSelectTournament(e.target.value);
                  }}
                >
                  {tournaments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.format})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Edit Tournament Name</span>
                <input
                  type="text"
                  value={activeTournament.name}
                  onChange={(e) =>
                    onUpdateTournament({ ...activeTournament, name: e.target.value })
                  }
                />
              </label>
            </div>
            <div className="row-2 mt-sm">
              <label className="field">
                <span>Match / Tournament Type</span>
                <select
                  value={activeStructure}
                  onChange={(e) => {
                    const st = e.target.value as TournamentStructure;
                    const validCounts =
                      st === 'friendly'
                        ? [2]
                        : st === 'knockout'
                        ? KNOCKOUT_TEAM_COUNTS
                        : LEAGUE_TEAM_COUNTS;
                    const nextMaxTeams = validCounts.includes(maxTeamsAllowed)
                      ? maxTeamsAllowed
                      : validCounts[0];
                    onUpdateTournament({
                      ...activeTournament,
                      structure: st,
                      maxTeams: nextMaxTeams,
                      roundRobinCount: st === 'league' ? activeTournament.roundRobinCount || 1 : undefined
                    });
                  }}
                >
                  <option value="friendly">Quick Match (2 Teams)</option>
                  <option value="league">League (Round Robin)</option>
                  <option value="knockout">Knockout (Elimination)</option>
                </select>
              </label>
              {activeStructure === 'league' ? (
                <label className="field">
                  <span>Round Robin (Times)</span>
                  <select
                    value={activeTournament.roundRobinCount || 1}
                    onChange={(e) =>
                      onUpdateTournament({
                        ...activeTournament,
                        roundRobinCount: Number(e.target.value) as RoundRobinCount
                      })
                    }
                  >
                    <option value={1}>1 Time (Single)</option>
                    <option value={2}>2 Times (Double)</option>
                  </select>
                </label>
              ) : (
                <div className="field" style={{ justifyContent: 'flex-end' }}>
                  <span className="muted-note">
                    {activeStructure === 'friendly'
                      ? 'Friendly 2-team quick match mode'
                      : `${activeBracketTeams.length} active • ${eliminatedSet.size} knocked out`}
                  </span>
                </div>
              )}
            </div>
            <div className="row-2 mt-sm">
              <label className="field">
                <span>Total Teams Allowed</span>
                <select
                  value={maxTeamsAllowed}
                  disabled={activeStructure === 'friendly'}
                  onChange={(e) =>
                    onUpdateTournament({
                      ...activeTournament,
                      maxTeams: Number(e.target.value)
                    })
                  }
                >
                  {(activeStructure === 'friendly'
                    ? [2]
                    : activeStructure === 'knockout'
                    ? KNOCKOUT_TEAM_COUNTS
                    : LEAGUE_TEAM_COUNTS
                  ).map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'Team' : 'Teams'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Players Per Team</span>
                <select
                  value={maxPlayersAllowed}
                  onChange={(e) =>
                    onUpdateTournament({
                      ...activeTournament,
                      playersPerTeam: Number(e.target.value)
                    })
                  }
                >
                  {PLAYER_COUNT_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n} Players
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="row-3 mt-sm">
              <label className="field">
                <span>Format</span>
                <select
                  value={activeTournament.format}
                  onChange={(e) => {
                    const fmt = e.target.value as CricketFormat;
                    onUpdateTournament({
                      ...activeTournament,
                      format: fmt,
                      oversPerInnings: FORMAT_OVERS[fmt]
                    });
                    setMatchOvers(FORMAT_OVERS[fmt]);
                  }}
                >
                  <option value="T10">T10</option>
                  <option value="T20">T20</option>
                  <option value="ODI">ODI</option>
                  <option value="CUSTOM">Custom</option>
                </select>
              </label>
              <label className="field">
                <span>Default Overs</span>
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={activeTournament.oversPerInnings}
                  onChange={(e) =>
                    onUpdateTournament({
                      ...activeTournament,
                      oversPerInnings: Math.max(0, Number(e.target.value) || 0)
                    })
                  }
                />
              </label>
              <label className="field">
                <span>Ground / Venue</span>
                <input
                  type="text"
                  value={activeTournament.venue}
                  onChange={(e) =>
                    onUpdateTournament({ ...activeTournament, venue: e.target.value })
                  }
                />
              </label>
            </div>
            <div className="field mt-sm">
              <span>Tournament Match Score HUD Theme (Applies to All Matches)</span>
              <div className="hud-theme-grid">
                {HUD_THEME_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`hud-theme-pill ${
                      (activeTournament.hudTheme || 'broadcast-dark') === t.id
                        ? 'hud-theme-pill-active'
                        : ''
                    }`}
                    onClick={() =>
                      onUpdateTournament({ ...activeTournament, hudTheme: t.id })
                    }
                  >
                    <span
                      className="hud-swatch"
                      style={{
                        background: t.bgPreview,
                        borderColor: t.accentColor
                      }}
                    >
                      <span className="hud-swatch-dot" style={{ background: t.accentColor }} />
                    </span>
                    <span className="hud-theme-label">{t.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <label className="field mt-sm">
              <span>Tournament HUD Layout</span>
              <select
                value={activeTournament.hudTemplate || 'tv-strip'}
                onChange={(e) =>
                  onUpdateTournament({
                    ...activeTournament,
                    hudTemplate: e.target.value as CricketTemplate
                  })
                }
              >
                {HUD_TEMPLATE_OPTIONS.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="row-between mt-sm">
              <span className="muted-note">{activeTournament.teams.length} teams registered</span>
              <div className="mini-btns">
                <button
                  className="btn btn-ghost btn-xs"
                  onClick={() => onDeleteTournament(activeTournament.id)}
                >
                  <Trash2 size={12} /> Delete
                </button>
                <button className="btn btn-ghost btn-xs" onClick={onClearAllData}>
                  Clear All Data
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* 2. Teams, Colors, Logos & Pre-Match Player Roster */}
      {activeTournament && (
        <div className="card">
          <div className="card-header">
            <span>
              <Shield size={14} /> Teams ({activeTournament.teams.length} / {maxTeamsAllowed})
            </span>
            <button
              className="btn btn-secondary btn-xs"
              disabled={!addingTeam && isTeamLimitReached}
              onClick={() => setAddingTeam((v) => !v)}
              title={
                isTeamLimitReached
                  ? `Maximum ${maxTeamsAllowed} teams reached`
                  : 'Add Team'
              }
            >
              <Plus size={12} /> {addingTeam ? 'Cancel' : isTeamLimitReached ? 'Teams Full' : 'Add Team'}
            </button>
          </div>

          {addingTeam && (
            <div className="team-designer mb-sm" style={{ marginBottom: 10 }}>
              <div className="row-team-fields">
                <label className="field">
                  <span>New Team Name</span>
                  <input
                    type="text"
                    value={newTeamName}
                    onChange={(e) => setNewTeamName(e.target.value)}
                    placeholder="Enter team name..."
                  />
                </label>
                <label className="field">
                  <span>Code</span>
                  <input
                    type="text"
                    maxLength={4}
                    value={newTeamShort}
                    onChange={(e) => setNewTeamShort(e.target.value.toUpperCase())}
                    placeholder="ABC"
                  />
                </label>
                <label className="field">
                  <span>Color</span>
                  <input
                    type="color"
                    value={newTeamPrimary}
                    onChange={(e) => setNewTeamPrimary(e.target.value)}
                  />
                </label>
              </div>
              <div className="row-between mt-sm">
                <div className="logo-upload-row" style={{ marginTop: 0 }}>
                  <label className="btn btn-secondary btn-xs upload-btn">
                    <Upload size={12} /> {newTeamLogo ? 'Logo Ready' : 'Upload Logo'}
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => readLogoFile(e.target.files?.[0], setNewTeamLogo)}
                    />
                  </label>
                  <label className="color-mini-pick">
                    <span>Accent</span>
                    <input
                      type="color"
                      value={newTeamSecondary}
                      onChange={(e) => setNewTeamSecondary(e.target.value)}
                    />
                  </label>
                </div>
                <button
                  className="btn btn-primary btn-xs"
                  disabled={!newTeamName.trim()}
                  onClick={handleCreateTeam}
                >
                  Save Team
                </button>
              </div>
            </div>
          )}

          {activeTournament.teams.length === 0 ? (
            <p className="muted-note">
              No teams added yet. Click <strong>Add Team</strong> to create your teams with custom logos, colors, and players.
            </p>
          ) : (
            <div className="chip-grid">
              {activeTournament.teams.map((team) => {
                const isOut = activeStructure === 'knockout' && eliminatedSet.has(team.id);
                return (
                  <button
                    key={team.id}
                    className={`chip chip-sm ${selectedTeam?.id === team.id ? 'chip-active' : ''}`}
                    style={isOut ? { opacity: 0.6, borderColor: 'rgba(220,38,38,0.5)' } : undefined}
                    onClick={() => setEditingTeamId(team.id)}
                  >
                    <span
                      className="team-dot"
                      style={{ backgroundColor: team.primaryColor }}
                    />
                    {team.shortName} ({team.players.length}){isOut ? ' • OUT' : ''}
                  </button>
                );
              })}
            </div>
          )}

          {selectedTeam && (
            <div className="team-designer mt-sm">
              <div className="row-team-fields">
                <label className="field">
                  <span>Team Name</span>
                  <input
                    type="text"
                    value={selectedTeam.name}
                    onChange={(e) =>
                      updateTeam(selectedTeam.id, (t) => ({ ...t, name: e.target.value }))
                    }
                  />
                </label>
                <label className="field">
                  <span>Code</span>
                  <input
                    type="text"
                    maxLength={4}
                    value={selectedTeam.shortName}
                    onChange={(e) =>
                      updateTeam(selectedTeam.id, (t) => ({
                        ...t,
                        shortName: e.target.value.toUpperCase()
                      }))
                    }
                  />
                </label>
                <label className="field">
                  <span>Primary</span>
                  <input
                    type="color"
                    value={selectedTeam.primaryColor}
                    onChange={(e) =>
                      updateTeam(selectedTeam.id, (t) => ({ ...t, primaryColor: e.target.value }))
                    }
                  />
                </label>
              </div>

              <div className="row-between mt-sm">
                <div className="logo-upload-row" style={{ marginTop: 0 }}>
                  {selectedTeam.logoDataUrl ? (
                    <img
                      src={selectedTeam.logoDataUrl}
                      alt={selectedTeam.shortName}
                      className="team-logo-thumb"
                    />
                  ) : (
                    <span
                      className="team-badge-preview"
                      style={{ backgroundColor: selectedTeam.primaryColor }}
                    >
                      {selectedTeam.shortName}
                    </span>
                  )}
                  <label className="btn btn-secondary btn-xs upload-btn">
                    <Upload size={12} /> {selectedTeam.logoDataUrl ? 'Change Logo' : 'Team Logo'}
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) =>
                        readLogoFile(e.target.files?.[0], (url) =>
                          updateTeam(selectedTeam.id, (t) => ({ ...t, logoDataUrl: url }))
                        )
                      }
                    />
                  </label>
                  {selectedTeam.logoDataUrl && (
                    <button
                      className="btn btn-ghost btn-xs"
                      onClick={() =>
                        updateTeam(selectedTeam.id, (t) => ({ ...t, logoDataUrl: undefined }))
                      }
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className="mini-btns">
                  <label className="color-mini-pick" title="Accent Color">
                    <span>Accent</span>
                    <input
                      type="color"
                      value={selectedTeam.secondaryColor}
                      onChange={(e) =>
                        updateTeam(selectedTeam.id, (t) => ({
                          ...t,
                          secondaryColor: e.target.value
                        }))
                      }
                    />
                  </label>
                  <button
                    className="btn btn-ghost btn-xs"
                    onClick={() => handleDeleteTeam(selectedTeam.id)}
                    title="Delete Team"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>

              {/* Player Roster Builder */}
              <div className="roster-section mt-sm">
                <div className="row-between">
                  <span className="roster-title">
                    <Users size={12} /> Squad Players ({selectedTeam.players.length} / {maxPlayersAllowed})
                  </span>
                  <button
                    className="btn btn-ghost btn-xs"
                    disabled={isSquadFull && !showBulkAdd}
                    onClick={() => setShowBulkAdd((b) => !b)}
                  >
                    {showBulkAdd ? 'Single Add' : 'Bulk Paste Names'}
                  </button>
                </div>

                {isSquadFull && (
                  <p className="muted-note mt-sm" style={{ color: '#fb923c' }}>
                    Squad limit reached ({maxPlayersAllowed} players max per team). Remove a player to add another.
                  </p>
                )}

                {showBulkAdd ? (
                  <div className="mt-sm">
                    <textarea
                      rows={4}
                      className="bulk-textarea"
                      disabled={isSquadFull}
                      value={bulkPlayersText}
                      onChange={(e) => setBulkPlayersText(e.target.value)}
                      placeholder={`Paste up to ${Math.max(0, maxPlayersAllowed - selectedTeam.players.length)} player names (one per line or comma separated)`}
                    />
                    <button
                      className="btn btn-primary btn-xs mt-sm"
                      disabled={isSquadFull}
                      onClick={handleBulkAddPlayers}
                    >
                      <UserPlus size={12} /> Add Players ({Math.max(0, maxPlayersAllowed - selectedTeam.players.length)} slots left)
                    </button>
                  </div>
                ) : (
                  <div className="add-player-row mt-sm">
                    <input
                      type="text"
                      disabled={isSquadFull}
                      value={newPlayerName}
                      onChange={(e) => setNewPlayerName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddPlayer();
                      }}
                      placeholder={
                        isSquadFull
                          ? `Max ${maxPlayersAllowed} players reached`
                          : 'Add player name...'
                      }
                    />
                    <select
                      disabled={isSquadFull}
                      value={newPlayerRole}
                      onChange={(e) => setNewPlayerRole(e.target.value as PlayerRole)}
                    >
                      <option value="BAT">BAT</option>
                      <option value="BOWL">BOWL</option>
                      <option value="AR">AR</option>
                      <option value="WK">WK</option>
                    </select>
                    <button
                      className="btn btn-primary btn-xs"
                      disabled={isSquadFull || !newPlayerName.trim()}
                      onClick={handleAddPlayer}
                    >
                      <Plus size={13} /> Add
                    </button>
                  </div>
                )}

                {selectedTeam.players.length === 0 ? (
                  <p className="muted-note mt-sm">No players added yet. Add players for this team above.</p>
                ) : (
                  <div className="player-list mt-sm">
                    {selectedTeam.players.map((p, idx) => (
                      <div key={p.id} className="player-row">
                        <span className="player-num">{idx + 1}.</span>
                        <input
                          type="text"
                          className="player-name-input"
                          value={p.name}
                          onChange={(e) =>
                            updateTeam(selectedTeam.id, (t) => ({
                              ...t,
                              players: t.players.map((pl) =>
                                pl.id === p.id ? { ...pl, name: e.target.value } : pl
                              )
                            }))
                          }
                        />
                        <select
                          className="player-role-select"
                          value={p.role}
                          onChange={(e) =>
                            updateTeam(selectedTeam.id, (t) => ({
                              ...t,
                              players: t.players.map((pl) =>
                                pl.id === p.id ? { ...pl, role: e.target.value as PlayerRole } : pl
                              )
                            }))
                          }
                        >
                          <option value="BAT">BAT</option>
                          <option value="BOWL">BOWL</option>
                          <option value="AR">AR</option>
                          <option value="WK">WK</option>
                        </select>
                        <button
                          className={`btn btn-xs ${p.isCaptain ? 'btn-warning' : 'btn-ghost'}`}
                          title="Toggle Captain (C)"
                          onClick={() =>
                            updateTeam(selectedTeam.id, (t) => ({
                              ...t,
                              players: t.players.map((pl) => ({
                                ...pl,
                                isCaptain: pl.id === p.id ? !pl.isCaptain : false
                              }))
                            }))
                          }
                        >
                          <Crown size={11} />
                        </button>
                        <button
                          className="btn btn-ghost btn-xs"
                          title="Remove Player"
                          onClick={() =>
                            updateTeam(selectedTeam.id, (t) => ({
                              ...t,
                              players: t.players.filter((pl) => pl.id !== p.id)
                            }))
                          }
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Pre-Match Setup & Launch Match */}
      {activeTournament && (
        <div className="card">
          <div className="card-header">
            <span><Edit3 size={14} /> Start / Load Match to Live Cam</span>
            {onShowBreakHud && (
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={onShowBreakHud}
              >
                Show Break HUD
              </button>
            )}
          </div>

          {activeTournament.teams.length < 2 ? (
            <p className="muted-note">
              Add at least 2 teams in this tournament to start a match.
            </p>
          ) : activeStructure === 'knockout' && activeBracketTeams.length < 2 ? (
            <div className="panel-stack">
              <p className="muted-note">
                Only {activeBracketTeams.length} active team left in this Knockout tournament ({eliminatedSet.size} knocked out).
              </p>
              {onShowBreakHud && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: '100%' }}
                  onClick={onShowBreakHud}
                >
                  Switch to Break HUD
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="row-2">
                <label className="field">
                  <span>Team A</span>
                  <select
                    value={matchTeamAId}
                    onChange={(e) => {
                      setMatchTeamAId(e.target.value);
                      if (tossWinnerId && tossWinnerId !== e.target.value && tossWinnerId !== matchTeamBId) {
                        setTossWinnerId(e.target.value);
                      }
                    }}
                  >
                    {activeTournament.teams.map((t) => {
                      const isOut = activeStructure === 'knockout' && eliminatedSet.has(t.id);
                      return (
                        <option key={t.id} value={t.id} disabled={isOut}>
                          {t.name} ({t.shortName}){isOut ? ' — Knocked Out' : ''}
                        </option>
                      );
                    })}
                  </select>
                </label>
                <label className="field">
                  <span>Team B</span>
                  <select
                    value={matchTeamBId}
                    onChange={(e) => setMatchTeamBId(e.target.value)}
                  >
                    {activeTournament.teams.map((t) => {
                      const isOut = activeStructure === 'knockout' && eliminatedSet.has(t.id);
                      return (
                        <option key={t.id} value={t.id} disabled={isOut}>
                          {t.name} ({t.shortName}){isOut ? ' — Knocked Out' : ''}
                        </option>
                      );
                    })}
                  </select>
                </label>
              </div>

              <div className="row-2 mt-sm">
                <label className="field">
                  <span>Toss Winner</span>
                  <select value={tossWinnerId} onChange={(e) => setTossWinnerId(e.target.value)}>
                    <option value="">Toss Pending (Before Toss)</option>
                    {activeTournament.teams
                      .filter((t) => t.id === matchTeamAId || t.id === matchTeamBId)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="field">
                  <span>Toss Decision</span>
                  <select
                    value={tossDecision}
                    onChange={(e) => setTossDecision(e.target.value as 'bat' | 'bowl')}
                  >
                    <option value="bat">Bat First</option>
                    <option value="bowl">Bowl First</option>
                  </select>
                </label>
              </div>

              <label className="field mt-sm">
                <span>
                  {activeStructure === 'friendly'
                    ? 'Match Label'
                    : activeStructure === 'knockout'
                    ? 'Round / Stage'
                    : 'Round / Match Type'}
                </span>
                <select
                  value={matchStage}
                  onChange={(e) => setMatchStage(e.target.value)}
                >
                  {matchTypeOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>

              <div className="row-2 mt-sm">
                <label className="field">
                  <span>Match Overs Type</span>
                  <select
                    value={matchOversMode}
                    onChange={(e) => {
                      const mode = e.target.value as 'DEFAULT' | CricketFormat;
                      setMatchOversMode(mode);
                      if (mode === 'DEFAULT') {
                        setMatchOvers(activeTournament.oversPerInnings);
                      } else {
                        setMatchOvers(FORMAT_OVERS[mode]);
                      }
                    }}
                  >
                    <option value="DEFAULT">
                      Tournament ({activeTournament.oversPerInnings})
                    </option>
                    <option value="T10">T10 (10)</option>
                    <option value="T20">T20 (20)</option>
                    <option value="ODI">ODI (50)</option>
                    <option value="CUSTOM">Custom (0)</option>
                  </select>
                </label>
                <label className="field">
                  <span>Overs</span>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={matchOvers}
                    onChange={(e) => {
                      setMatchOversMode('CUSTOM');
                      setMatchOvers(Math.max(0, Number(e.target.value) || 0));
                    }}
                  />
                </label>
              </div>

              {/* Pre-Match Lineup & Substitute Check for Team A & Team B */}
              {[
                {
                  side: 'A' as const,
                  team: matchTeamAObj,
                  playedBefore: teamAPlayedBefore,
                  mode: lineupModeA,
                  setMode: setLineupModeA,
                  selectedIds: playingIdsA,
                  subName: subNameA,
                  setSubName: setSubNameA,
                  subRole: subRoleA,
                  setSubRole: setSubRoleA
                },
                {
                  side: 'B' as const,
                  team: matchTeamBObj,
                  playedBefore: teamBPlayedBefore,
                  mode: lineupModeB,
                  setMode: setLineupModeB,
                  selectedIds: playingIdsB,
                  subName: subNameB,
                  setSubName: setSubNameB,
                  subRole: subRoleB,
                  setSubRole: setSubRoleB
                }
              ].map((entry) => {
                if (!entry.team || !entry.playedBefore) return null;
                const t = entry.team;
                return (
                  <div key={`lineup-${entry.side}`} className="lineup-box mt-sm">
                    <div className="row-between">
                      <span className="roster-title">
                        <Users size={12} /> {t.shortName} Playing {maxPlayersAllowed}
                      </span>
                      <div className="mini-btns">
                        <button
                          type="button"
                          className={`chip chip-sm ${entry.mode === 'same' ? 'chip-active' : ''}`}
                          onClick={() => {
                            entry.setMode('same');
                            const defIds = computeDefaultPlayingIds(t);
                            if (entry.side === 'A') setPlayingIdsA(defIds);
                            else setPlayingIdsB(defIds);
                          }}
                        >
                          Same Playing {maxPlayersAllowed}
                        </button>
                        <button
                          type="button"
                          className={`chip chip-sm ${entry.mode === 'substitute' ? 'chip-active' : ''}`}
                          onClick={() => entry.setMode('substitute')}
                        >
                          Substitute / Change
                        </button>
                      </div>
                    </div>

                    {entry.mode === 'substitute' && (
                      <div className="mt-sm">
                        <div className="muted-note" style={{ marginBottom: 6 }}>
                          Selected for this match: <strong>{entry.selectedIds.length} / {maxPlayersAllowed}</strong> (unchecked players remain saved in DB)
                        </div>
                        <div className="lineup-check-grid">
                          {t.players.map((pl) => {
                            const checked = entry.selectedIds.includes(pl.id);
                            const disableNewCheck =
                              !checked && entry.selectedIds.length >= maxPlayersAllowed;
                            return (
                              <label
                                key={pl.id}
                                className={`lineup-check-item ${checked ? 'lineup-checked' : ''}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={disableNewCheck}
                                  onChange={() => handleToggleMatchPlayer(entry.side, pl.id)}
                                />
                                <span>
                                  {pl.name} ({pl.role})
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        <div className="add-player-row mt-sm">
                          <input
                            type="text"
                            value={entry.subName}
                            onChange={(e) => entry.setSubName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleAddSubstitute(entry.side);
                            }}
                            placeholder="Add substitute player name..."
                          />
                          <select
                            value={entry.subRole}
                            onChange={(e) => entry.setSubRole(e.target.value as PlayerRole)}
                          >
                            <option value="BAT">BAT</option>
                            <option value="BOWL">BOWL</option>
                            <option value="AR">AR</option>
                            <option value="WK">WK</option>
                          </select>
                          <button
                            type="button"
                            className="btn btn-secondary btn-xs"
                            disabled={!entry.subName.trim()}
                            onClick={() => handleAddSubstitute(entry.side)}
                          >
                            + Sub
                          </button>
                        </div>
                        {entry.selectedIds.length >= maxPlayersAllowed && (
                          <div className="muted-note" style={{ color: '#fb923c', marginTop: 4 }}>
                            Playing {maxPlayersAllowed} full — uncheck a resting player above to put the substitute into this match&apos;s playing squad.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {onPreviewUpcomingMatch && matchTeamAObj && matchTeamBObj && matchTeamAId !== matchTeamBId && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm mt-sm"
                  style={{ width: '100%' }}
                  onClick={() =>
                    onPreviewUpcomingMatch({
                      teamA: matchTeamAObj,
                      teamB: matchTeamBObj,
                      teamAName: matchTeamAObj.name,
                      teamBName: matchTeamBObj.name,
                      matchStage,
                      maxOvers: matchOvers,
                      tournamentName: activeTournament.name,
                      venue: activeTournament.venue
                    })
                  }
                >
                  Show Upcoming Match Details on HUD
                </button>
              )}

              <button
                className="btn btn-primary btn-sm mt-sm"
                style={{ width: '100%' }}
                disabled={!matchTeamAId || !matchTeamBId || matchTeamAId === matchTeamBId}
                onClick={() =>
                  onStartMatch({
                    teamAId: matchTeamAId,
                    teamBId: matchTeamBId,
                    tossWinnerId,
                    tossDecision,
                    matchStage,
                    maxOvers: matchOvers,
                    venue: activeTournament.venue,
                    playingTeamAIds:
                      lineupModeA === 'substitute'
                        ? playingIdsA
                        : computeDefaultPlayingIds(matchTeamAObj),
                    playingTeamBIds:
                      lineupModeB === 'substitute'
                        ? playingIdsB
                        : computeDefaultPlayingIds(matchTeamBObj)
                  })
                }
              >
                {matchTeamAId === matchTeamBId
                  ? 'Select Two Different Teams'
                  : 'Load Match & Start Live Scoreboard'}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
