import React, { useEffect, useState } from 'react';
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
  CricketTournament,
  PlayerRole
} from '../types/cricket';
import { makeId } from '../presets/cricketDefaults';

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
  onStartMatch: (params: {
    teamAId: string;
    teamBId: string;
    tossWinnerId: string;
    tossDecision: 'bat' | 'bowl';
    matchStage: string;
    maxOvers: number;
    venue: string;
  }) => void;
}

const FORMAT_OVERS: Record<CricketFormat, number> = {
  T10: 10,
  T20: 20,
  ODI: 50,
  CUSTOM: 12
};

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
  onStartMatch
}) => {
  const [creatingTournament, setCreatingTournament] = useState(!activeTournament);
  const [newTourName, setNewTourName] = useState('');
  const [newTourFormat, setNewTourFormat] = useState<CricketFormat>('T20');
  const [newTourOvers, setNewTourOvers] = useState(20);
  const [newTourVenue, setNewTourVenue] = useState('');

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
  const [matchStage, setMatchStage] = useState('');
  const [matchOvers, setMatchOvers] = useState(activeTournament?.oversPerInnings || 20);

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
    if (!teams.some((t) => t.id === matchTeamAId)) {
      setMatchTeamAId(teams[0]?.id || '');
    }
    if (!teams.some((t) => t.id === matchTeamBId)) {
      setMatchTeamBId(teams[1]?.id || teams[0]?.id || '');
    }
    if (!teams.some((t) => t.id === tossWinnerId)) {
      setTossWinnerId(teams[0]?.id || '');
    }
    setMatchOvers(activeTournament.oversPerInnings);
  }, [activeTournament, editingTeamId, matchTeamAId, matchTeamBId, tossWinnerId]);

  const selectedTeam =
    activeTournament?.teams.find((t) => t.id === editingTeamId) ||
    activeTournament?.teams[0] ||
    null;

  const handleCreateTournament = () => {
    const name = newTourName.trim();
    if (!name) return;
    const created: CricketTournament = {
      id: makeId('tour'),
      name,
      format: newTourFormat,
      oversPerInnings: Math.max(1, newTourOvers),
      venue: newTourVenue.trim(),
      teams: [],
      createdAt: new Date().toISOString()
    };
    onCreateTournament(created);
    setCreatingTournament(false);
    setAddingTeam(true);
    setNewTourName('');
    setNewTourVenue('');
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
    const names = bulkPlayersText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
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

  return (
    <div className="panel-stack">
      {/* 1. Tournament Selector & Creator */}
      <div className="card card-accent">
        <div className="card-header">
          <span><Trophy size={14} /> Custom Tournament</span>
          {activeTournament && (
            <button
              className="btn btn-primary btn-xs"
              onClick={() => setCreatingTournament((c) => !c)}
            >
              <Plus size={12} /> {creatingTournament ? 'Cancel' : 'New Tournament'}
            </button>
          )}
        </div>

        {creatingTournament || !activeTournament ? (
          <div className="panel-stack">
            <label className="field">
              <span>Tournament Name</span>
              <input
                type="text"
                value={newTourName}
                onChange={(e) => setNewTourName(e.target.value)}
                placeholder="Enter tournament name..."
              />
            </label>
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
                  min={1}
                  max={90}
                  value={newTourOvers}
                  onChange={(e) => setNewTourOvers(Number(e.target.value) || 10)}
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
            <button
              className="btn btn-primary btn-sm"
              disabled={!newTourName.trim()}
              onClick={handleCreateTournament}
            >
              <CheckCircle2 size={14} /> Create Tournament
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
                  min={1}
                  max={90}
                  value={activeTournament.oversPerInnings}
                  onChange={(e) =>
                    onUpdateTournament({
                      ...activeTournament,
                      oversPerInnings: Math.max(1, Number(e.target.value) || 20)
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
            <span><Shield size={14} /> Teams & Pre-Match Players</span>
            <button
              className="btn btn-secondary btn-xs"
              onClick={() => setAddingTeam((v) => !v)}
            >
              <Plus size={12} /> {addingTeam ? 'Cancel' : 'Add Team'}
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
              {activeTournament.teams.map((team) => (
                <button
                  key={team.id}
                  className={`chip chip-sm ${selectedTeam?.id === team.id ? 'chip-active' : ''}`}
                  onClick={() => setEditingTeamId(team.id)}
                >
                  <span
                    className="team-dot"
                    style={{ backgroundColor: team.primaryColor }}
                  />
                  {team.shortName} ({team.players.length})
                </button>
              ))}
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
                    <Users size={12} /> Squad Players ({selectedTeam.players.length})
                  </span>
                  <button
                    className="btn btn-ghost btn-xs"
                    onClick={() => setShowBulkAdd((b) => !b)}
                  >
                    {showBulkAdd ? 'Single Add' : 'Bulk Paste Names'}
                  </button>
                </div>

                {showBulkAdd ? (
                  <div className="mt-sm">
                    <textarea
                      rows={4}
                      className="bulk-textarea"
                      value={bulkPlayersText}
                      onChange={(e) => setBulkPlayersText(e.target.value)}
                      placeholder="Paste player names (one per line or comma separated)"
                    />
                    <button className="btn btn-primary btn-xs mt-sm" onClick={handleBulkAddPlayers}>
                      <UserPlus size={12} /> Add All Players to {selectedTeam.shortName}
                    </button>
                  </div>
                ) : (
                  <div className="add-player-row mt-sm">
                    <input
                      type="text"
                      value={newPlayerName}
                      onChange={(e) => setNewPlayerName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleAddPlayer();
                      }}
                      placeholder="Add player name..."
                    />
                    <select
                      value={newPlayerRole}
                      onChange={(e) => setNewPlayerRole(e.target.value as PlayerRole)}
                    >
                      <option value="BAT">BAT</option>
                      <option value="BOWL">BOWL</option>
                      <option value="AR">AR</option>
                      <option value="WK">WK</option>
                    </select>
                    <button className="btn btn-primary btn-xs" onClick={handleAddPlayer}>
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
          </div>

          {activeTournament.teams.length < 2 ? (
            <p className="muted-note">
              Add at least 2 teams in this tournament to start a match.
            </p>
          ) : (
            <>
              <div className="row-2">
                <label className="field">
                  <span>Team A</span>
                  <select
                    value={matchTeamAId}
                    onChange={(e) => {
                      setMatchTeamAId(e.target.value);
                      if (tossWinnerId !== e.target.value && tossWinnerId !== matchTeamBId) {
                        setTossWinnerId(e.target.value);
                      }
                    }}
                  >
                    {activeTournament.teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.shortName})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Team B</span>
                  <select
                    value={matchTeamBId}
                    onChange={(e) => setMatchTeamBId(e.target.value)}
                  >
                    {activeTournament.teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.shortName})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="row-2 mt-sm">
                <label className="field">
                  <span>Toss Winner</span>
                  <select value={tossWinnerId} onChange={(e) => setTossWinnerId(e.target.value)}>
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

              <div className="row-2 mt-sm">
                <label className="field">
                  <span>Match Stage</span>
                  <input
                    type="text"
                    value={matchStage}
                    onChange={(e) => setMatchStage(e.target.value)}
                    placeholder="e.g. MATCH 1 / SEMI FINAL / FINAL"
                  />
                </label>
                <label className="field">
                  <span>Overs</span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={matchOvers}
                    onChange={(e) => setMatchOvers(Math.max(1, Number(e.target.value) || 20))}
                  />
                </label>
              </div>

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
                    venue: activeTournament.venue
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
