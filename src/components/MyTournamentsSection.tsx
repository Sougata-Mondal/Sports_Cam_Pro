import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Calendar,
  Check,
  Edit3,
  Flame,
  MapPin,
  Plus,
  Shield,
  Target,
  Trash2,
  Trophy,
  Users,
  Video,
  X
} from 'lucide-react';
import {
  CricketFormat,
  CricketMatchState,
  CricketTeam,
  CricketTournament,
  InningsSnapshot,
  RoundRobinCount,
  TournamentStructure
} from '../types/cricket';
import { getEliminatedTeamIds } from '../presets/cricketDefaults';
import { formatOvers } from '../utils/canvasScoreboard';

interface MyTournamentsSectionProps {
  tournaments: CricketTournament[];
  activeMatch: CricketMatchState | null;
  onSelectTournamentForStudio: (tournamentId: string) => void;
  onUpdateTournament: (updated: CricketTournament) => void;
  onDeleteTournament: (tournamentId: string) => void;
  onDeleteMatchRecord: (tournamentId: string, matchId: string) => void;
  onBackToStudio: () => void;
  onGoToCreateTournament: () => void;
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

interface AggregatedBatter {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  teamShort: string;
  teamColor: string;
  innings: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  highest: number;
  highestNotOut: boolean;
  outs: number;
}

interface AggregatedBowler {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  teamShort: string;
  teamColor: string;
  innings: number;
  balls: number;
  runs: number;
  wickets: number;
  bestWickets: number;
  bestRuns: number;
}

interface TeamStanding {
  team: CricketTeam;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  runsFor: number;
  ballsFor: number;
  runsAgainst: number;
  ballsAgainst: number;
}

function buildLiveInningsList(
  match: CricketMatchState | null,
  tournamentId: string
): InningsSnapshot[] {
  if (!match || match.tournamentId !== tournamentId) return [];
  const list: InningsSnapshot[] = [];
  if (match.firstInnings) {
    list.push(match.firstInnings);
  }
  if (
    match.innings.runs > 0 ||
    match.innings.wickets > 0 ||
    match.innings.legalBalls > 0 ||
    Object.keys(match.innings.batterStats).length > 0
  ) {
    list.push({
      battingTeamId: match.innings.battingTeamId,
      bowlingTeamId: match.innings.bowlingTeamId,
      runs: match.innings.runs,
      wickets: match.innings.wickets,
      legalBalls: match.innings.legalBalls,
      batterStats: match.innings.batterStats,
      bowlerStats: match.innings.bowlerStats
    });
  }
  return list;
}

export const MyTournamentsSection: React.FC<MyTournamentsSectionProps> = ({
  tournaments,
  activeMatch,
  onSelectTournamentForStudio,
  onUpdateTournament,
  onDeleteTournament,
  onDeleteMatchRecord,
  onBackToStudio,
  onGoToCreateTournament
}) => {
  // null = First Page (List of all tournaments), string = Full Details view for clicked tournament
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);
  const [includeLiveMatch, setIncludeLiveMatch] = useState(true);

  // Edit / Delete state
  const [editingTournamentId, setEditingTournamentId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editFormat, setEditFormat] = useState<CricketFormat>('T20');
  const [editStructure, setEditStructure] = useState<TournamentStructure>('league');
  const [editRoundRobin, setEditRoundRobin] = useState<RoundRobinCount>(1);
  const [editMaxTeams, setEditMaxTeams] = useState<number>(8);
  const [editPlayersPerTeam, setEditPlayersPerTeam] = useState<number>(11);
  const [editOvers, setEditOvers] = useState(20);
  const [editVenue, setEditVenue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const selectedTournament = useMemo(
    () =>
      selectedTournamentId
        ? tournaments.find((t) => t.id === selectedTournamentId) || null
        : null,
    [tournaments, selectedTournamentId]
  );

  const eliminatedSet = useMemo(
    () => getEliminatedTeamIds(selectedTournament),
    [selectedTournament]
  );

  const startEdit = (t: CricketTournament) => {
    setEditingTournamentId(t.id);
    setEditName(t.name);
    setEditFormat(t.format);
    setEditStructure(t.structure || 'league');
    setEditRoundRobin(t.roundRobinCount || 1);
    setEditMaxTeams(
      t.structure === 'friendly' ? 2 : t.maxTeams || (t.structure === 'knockout' ? 8 : 8)
    );
    setEditPlayersPerTeam(t.playersPerTeam || 11);
    setEditOvers(t.oversPerInnings);
    setEditVenue(t.venue);
    setConfirmDeleteId(null);
  };

  const saveEdit = (t: CricketTournament) => {
    const cleanName = editName.trim();
    if (!cleanName) return;
    onUpdateTournament({
      ...t,
      name: cleanName,
      format: editFormat,
      structure: editStructure,
      roundRobinCount: editStructure === 'league' ? editRoundRobin : undefined,
      maxTeams: editMaxTeams,
      playersPerTeam: editPlayersPerTeam,
      oversPerInnings: Math.max(0, editOvers),
      venue: editVenue.trim()
    });
    setEditingTournamentId(null);
  };

  const stats = useMemo(() => {
    if (!selectedTournament) return null;

    const teamLookup = new Map<string, CricketTeam>();
    const playerLookup = new Map<string, { name: string; team: CricketTeam }>();

    selectedTournament.teams.forEach((team) => {
      teamLookup.set(team.id, team);
      team.players.forEach((p) => {
        playerLookup.set(p.id, { name: p.name, team });
      });
    });

    const battersMap = new Map<string, AggregatedBatter>();
    const bowlersMap = new Map<string, AggregatedBowler>();
    const standingsMap = new Map<string, TeamStanding>();

    selectedTournament.teams.forEach((team) => {
      standingsMap.set(team.id, {
        team,
        played: 0,
        won: 0,
        lost: 0,
        tied: 0,
        points: 0,
        runsFor: 0,
        ballsFor: 0,
        runsAgainst: 0,
        ballsAgainst: 0
      });
    });

    let totalRuns = 0;
    let totalWickets = 0;
    let totalFours = 0;
    let totalSixes = 0;
    let completedMatchesCount = 0;

    const processInningsSnapshot = (snap: InningsSnapshot) => {
      totalRuns += snap.runs;
      totalWickets += snap.wickets;

      Object.values(snap.batterStats).forEach((b) => {
        if (b.balls === 0 && b.runs === 0 && !b.isOut) return;
        const pInfo = playerLookup.get(b.playerId);
        const batTeam = pInfo?.team || teamLookup.get(snap.battingTeamId);
        if (!batTeam) return;

        totalFours += b.fours;
        totalSixes += b.sixes;

        const existing = battersMap.get(b.playerId) || {
          playerId: b.playerId,
          playerName: pInfo?.name || 'Unknown Batter',
          teamId: batTeam.id,
          teamName: batTeam.name,
          teamShort: batTeam.shortName,
          teamColor: batTeam.primaryColor,
          innings: 0,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          highest: -1,
          highestNotOut: false,
          outs: 0
        };

        existing.innings += 1;
        existing.runs += b.runs;
        existing.balls += b.balls;
        existing.fours += b.fours;
        existing.sixes += b.sixes;
        if (b.isOut) existing.outs += 1;
        if (
          b.runs > existing.highest ||
          (b.runs === existing.highest && !b.isOut && existing.highestNotOut === false)
        ) {
          existing.highest = b.runs;
          existing.highestNotOut = !b.isOut;
        }
        battersMap.set(b.playerId, existing);
      });

      Object.values(snap.bowlerStats).forEach((bw) => {
        if (bw.balls === 0 && bw.runs === 0 && bw.wickets === 0) return;
        const pInfo = playerLookup.get(bw.playerId);
        const bowlTeam = pInfo?.team || teamLookup.get(snap.bowlingTeamId);
        if (!bowlTeam) return;

        const existing = bowlersMap.get(bw.playerId) || {
          playerId: bw.playerId,
          playerName: pInfo?.name || 'Unknown Bowler',
          teamId: bowlTeam.id,
          teamName: bowlTeam.name,
          teamShort: bowlTeam.shortName,
          teamColor: bowlTeam.primaryColor,
          innings: 0,
          balls: 0,
          runs: 0,
          wickets: 0,
          bestWickets: -1,
          bestRuns: 999
        };

        existing.innings += 1;
        existing.balls += bw.balls;
        existing.runs += bw.runs;
        existing.wickets += bw.wickets;

        if (
          bw.wickets > existing.bestWickets ||
          (bw.wickets === existing.bestWickets && bw.runs < existing.bestRuns)
        ) {
          existing.bestWickets = bw.wickets;
          existing.bestRuns = bw.runs;
        }
        bowlersMap.set(bw.playerId, existing);
      });
    };

    const savedMatches = selectedTournament.matches || [];
    savedMatches.forEach((m) => {
      completedMatchesCount += 1;
      if (m.innings1) processInningsSnapshot(m.innings1);
      if (m.innings2) processInningsSnapshot(m.innings2);

      const stA = standingsMap.get(m.teamAId);
      const stB = standingsMap.get(m.teamBId);
      if (stA && stB) {
        stA.played += 1;
        stB.played += 1;
        if (m.winnerTeamId === m.teamAId) {
          stA.won += 1;
          stA.points += 2;
          stB.lost += 1;
        } else if (m.winnerTeamId === m.teamBId) {
          stB.won += 1;
          stB.points += 2;
          stA.lost += 1;
        } else {
          stA.tied += 1;
          stB.tied += 1;
          stA.points += 1;
          stB.points += 1;
        }
      }

      [m.innings1, m.innings2].forEach((inn) => {
        if (!inn) return;
        const batSt = standingsMap.get(inn.battingTeamId);
        const bowlSt = standingsMap.get(inn.bowlingTeamId);
        const ballsUsed = inn.wickets >= 10 ? m.maxOvers * 6 : inn.legalBalls;
        if (batSt) {
          batSt.runsFor += inn.runs;
          batSt.ballsFor += ballsUsed;
        }
        if (bowlSt) {
          bowlSt.runsAgainst += inn.runs;
          bowlSt.ballsAgainst += ballsUsed;
        }
      });
    });

    if (includeLiveMatch) {
      const liveList = buildLiveInningsList(activeMatch, selectedTournament.id);
      liveList.forEach((snap) => processInningsSnapshot(snap));
    }

    const mostRuns = Array.from(battersMap.values()).sort(
      (a, b) => b.runs - a.runs || b.highest - a.highest || a.balls - b.balls
    );
    const mostWickets = Array.from(bowlersMap.values()).sort(
      (a, b) => b.wickets - a.wickets || a.runs - b.runs || b.balls - a.balls
    );
    const highestScores = [...mostRuns].sort((a, b) => b.highest - a.highest || b.runs - a.runs);
    const bestBowling = [...mostWickets].sort(
      (a, b) => b.bestWickets - a.bestWickets || a.bestRuns - b.bestRuns
    );
    const mostSixes = [...mostRuns].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs);
    const mostFours = [...mostRuns].sort((a, b) => b.fours - a.fours || b.runs - a.runs);

    const standings = Array.from(standingsMap.values()).sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      const nrrA =
        (a.ballsFor > 0 ? a.runsFor / (a.ballsFor / 6) : 0) -
        (a.ballsAgainst > 0 ? a.runsAgainst / (a.ballsAgainst / 6) : 0);
      const nrrB =
        (b.ballsFor > 0 ? b.runsFor / (b.ballsFor / 6) : 0) -
        (b.ballsAgainst > 0 ? b.runsAgainst / (b.ballsAgainst / 6) : 0);
      return nrrB - nrrA;
    });

    return {
      totalRuns,
      totalWickets,
      totalFours,
      totalSixes,
      completedMatchesCount,
      mostRuns,
      mostWickets,
      highestScores,
      bestBowling,
      mostSixes,
      mostFours,
      standings,
      savedMatches: [...savedMatches].reverse()
    };
  }, [selectedTournament, activeMatch, includeLiveMatch]);

  // PAGE 1: ALL TOURNAMENTS LIST (with Edit & Delete)
  if (!selectedTournament) {
    return (
      <div className="my-tournaments-page">
        <div className="mt-header">
          <div>
            <h1 className="mt-title">
              <Trophy size={22} /> My Tournaments ({tournaments.length})
            </h1>
            <p className="mt-subtitle">
              Click any tournament to view Most Runs, Most Wickets, Points Table &amp; Full Details
            </p>
          </div>
          <div className="mt-header-actions">
            <button className="btn btn-secondary btn-sm" onClick={onGoToCreateTournament}>
              <Plus size={14} /> New Tournament
            </button>
            <button className="btn btn-primary btn-sm" onClick={onBackToStudio}>
              <Video size={14} /> Back to Live Camera
            </button>
          </div>
        </div>

        {tournaments.length === 0 ? (
          <div className="card mt-empty-card">
            <Trophy size={38} className="mt-empty-icon" />
            <h2>No Tournaments Created Yet</h2>
            <p className="muted-note">
              Create your first cricket tournament, add teams with logos &amp; player rosters, and start scoring!
            </p>
            <button className="btn btn-primary btn-sm mt-sm" onClick={onGoToCreateTournament}>
              <Plus size={14} /> Create First Tournament
            </button>
          </div>
        ) : (
          <div className="tour-list-grid">
            {tournaments.map((t) => {
              const matchCount = (t.matches || []).length;
              const playerCount = t.teams.reduce((sum, tm) => sum + tm.players.length, 0);
              const isLiveHere = activeMatch?.tournamentId === t.id;
              const isEditing = editingTournamentId === t.id;
              const isConfirmDelete = confirmDeleteId === t.id;

              return (
                <div
                  key={t.id}
                  className="tour-list-card"
                  onClick={() => {
                    if (!isEditing) {
                      setSelectedTournamentId(t.id);
                      setConfirmDeleteId(null);
                    }
                  }}
                >
                  {isEditing ? (
                    <div
                      className="panel-stack"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="card-header" style={{ marginBottom: 4 }}>
                        <span>Edit Tournament</span>
                        <button
                          className="btn btn-ghost btn-xs"
                          onClick={() => setEditingTournamentId(null)}
                        >
                          <X size={13} />
                        </button>
                      </div>
                      <label className="field">
                        <span>Tournament Name</span>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                        />
                      </label>
                      <div className="row-2">
                        <label className="field">
                          <span>Type</span>
                          <select
                            value={editStructure}
                            onChange={(e) => {
                              const st = e.target.value as TournamentStructure;
                              setEditStructure(st);
                              const valid =
                                st === 'friendly'
                                  ? [2]
                                  : st === 'knockout'
                                  ? KNOCKOUT_TEAM_COUNTS
                                  : LEAGUE_TEAM_COUNTS;
                              if (!valid.includes(editMaxTeams)) {
                                setEditMaxTeams(valid[0]);
                              }
                            }}
                          >
                            <option value="friendly">Quick Match</option>
                            <option value="league">League</option>
                            <option value="knockout">Knockout</option>
                          </select>
                        </label>
                        {editStructure === 'league' ? (
                          <label className="field">
                            <span>Round Robin</span>
                            <select
                              value={editRoundRobin}
                              onChange={(e) =>
                                setEditRoundRobin(Number(e.target.value) as RoundRobinCount)
                              }
                            >
                              <option value={1}>1 Time</option>
                              <option value={2}>2 Times</option>
                            </select>
                          </label>
                        ) : (
                          <div className="field" style={{ justifyContent: 'flex-end' }}>
                            <span className="muted-note">
                              {editStructure === 'friendly'
                                ? 'Friendly 2-team match'
                                : 'Loser knocked out'}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="row-2">
                        <label className="field">
                          <span>Total Teams</span>
                          <select
                            value={editMaxTeams}
                            disabled={editStructure === 'friendly'}
                            onChange={(e) => setEditMaxTeams(Number(e.target.value))}
                          >
                            {(editStructure === 'friendly'
                              ? [2]
                              : editStructure === 'knockout'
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
                          <span>Players / Team</span>
                          <select
                            value={editPlayersPerTeam}
                            onChange={(e) => setEditPlayersPerTeam(Number(e.target.value))}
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
                            value={editFormat}
                            onChange={(e) => {
                              const fmt = e.target.value as CricketFormat;
                              setEditFormat(fmt);
                              setEditOvers(FORMAT_OVERS[fmt]);
                            }}
                          >
                            <option value="T10">T10</option>
                            <option value="T20">T20</option>
                            <option value="ODI">ODI</option>
                            <option value="CUSTOM">Custom</option>
                          </select>
                        </label>
                        <label className="field">
                          <span>Overs</span>
                          <input
                            type="number"
                            min={0}
                            max={90}
                            value={editOvers}
                            onChange={(e) => setEditOvers(Math.max(0, Number(e.target.value) || 0))}
                          />
                        </label>
                        <label className="field">
                          <span>Venue</span>
                          <input
                            type="text"
                            value={editVenue}
                            onChange={(e) => setEditVenue(e.target.value)}
                          />
                        </label>
                      </div>
                      <div className="row-between">
                        <button
                          className="btn btn-secondary btn-xs"
                          onClick={() => setEditingTournamentId(null)}
                        >
                          Cancel
                        </button>
                        <button
                          className="btn btn-primary btn-xs"
                          disabled={!editName.trim()}
                          onClick={() => saveEdit(t)}
                        >
                          <Check size={12} /> Save Changes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="tour-card-top">
                        <div>
                          <div className="tour-list-name">
                            {t.name}
                            {isLiveHere && <span className="live-mini-tag"> • LIVE</span>}
                          </div>
                          <div className="tour-card-meta" style={{ marginTop: 4 }}>
                            <MapPin size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                            {t.venue || 'No venue specified'} •{' '}
                            {t.structure === 'friendly'
                              ? 'Quick Match (Friendly)'
                              : t.structure === 'knockout'
                              ? 'Knockout'
                              : `League (${t.roundRobinCount || 1}x Round Robin)`}
                          </div>
                        </div>
                        <span className="sport-badge">
                          {t.format} ({t.oversPerInnings} Ov)
                        </span>
                      </div>

                      <div className="tour-list-stats">
                        <span>
                          <Shield size={12} /> {t.teams.length}/{t.maxTeams || 8} Teams
                        </span>
                        <span>
                          <Users size={12} /> {playerCount} Players ({t.playersPerTeam || 11}/team)
                        </span>
                        <span><Trophy size={12} /> {matchCount} Matches</span>
                      </div>

                      <div
                        className="tour-list-footer"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          className="btn btn-primary btn-xs"
                          onClick={() => setSelectedTournamentId(t.id)}
                        >
                          View Details
                        </button>

                        <div className="mini-btns">
                          <button
                            className="btn btn-secondary btn-xs"
                            onClick={() => startEdit(t)}
                            title="Edit Tournament"
                          >
                            <Edit3 size={12} /> Edit
                          </button>

                          {isConfirmDelete ? (
                            <>
                              <button
                                className="btn btn-danger btn-xs"
                                onClick={() => {
                                  onDeleteTournament(t.id);
                                  setConfirmDeleteId(null);
                                }}
                              >
                                Confirm
                              </button>
                              <button
                                className="btn btn-ghost btn-xs"
                                onClick={() => setConfirmDeleteId(null)}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              className="btn btn-danger btn-xs"
                              onClick={() => setConfirmDeleteId(t.id)}
                              title="Delete Tournament"
                            >
                              <Trash2 size={12} /> Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // PAGE 2: FULL DETAILS FOR CLICKED TOURNAMENT
  const topBatter = stats?.mostRuns[0];
  const topBowler = stats?.mostWickets[0];
  const topScore = stats?.highestScores[0];
  const topBowlFig = stats?.bestBowling[0];
  const topSixer = stats?.mostSixes[0];

  return (
    <div className="my-tournaments-page">
      <div className="mt-header">
        <div>
          <div className="row-between" style={{ justifyContent: 'flex-start', gap: 10 }}>
            <button
              className="btn btn-secondary btn-xs"
              onClick={() => {
                setSelectedTournamentId(null);
                setEditingTournamentId(null);
                setConfirmDeleteId(null);
              }}
            >
              <ArrowLeft size={13} /> All Tournaments
            </button>
            <span className="sport-badge">
              {selectedTournament.format} ({selectedTournament.oversPerInnings} Overs)
            </span>
            <span className="sport-badge">
              {selectedTournament.structure === 'friendly'
                ? 'Quick Match (Friendly)'
                : selectedTournament.structure === 'knockout'
                ? 'Knockout'
                : `League (${selectedTournament.roundRobinCount || 1}x Round Robin)`}
            </span>
          </div>
          <h1 className="mt-title" style={{ marginTop: 8 }}>
            <Trophy size={22} /> {selectedTournament.name}
          </h1>
          <p className="mt-subtitle">
            {selectedTournament.venue || 'Main Ground'} • {selectedTournament.teams.length} Teams •{' '}
            {(selectedTournament.matches || []).length} Completed Matches
          </p>
        </div>

        <div className="mt-header-actions">
          <label className="toggle-inline">
            <input
              type="checkbox"
              checked={includeLiveMatch}
              onChange={(e) => setIncludeLiveMatch(e.target.checked)}
            />
            Include Live Match
          </label>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => onSelectTournamentForStudio(selectedTournament.id)}
          >
            <Shield size={14} /> Open in Studio
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => startEdit(selectedTournament)}
          >
            <Edit3 size={14} /> Edit
          </button>
          <button
            className="btn btn-danger btn-sm"
            onClick={() => {
              onDeleteTournament(selectedTournament.id);
              setSelectedTournamentId(null);
            }}
          >
            <Trash2 size={14} /> Delete
          </button>
          <button className="btn btn-primary btn-sm" onClick={onBackToStudio}>
            <Video size={14} /> Live Camera
          </button>
        </div>
      </div>

      {/* Inline Edit Card inside Details Page if Edit clicked */}
      {editingTournamentId === selectedTournament.id && (
        <div className="card card-accent">
          <div className="card-header">
            <span>Edit {selectedTournament.name}</span>
            <button
              className="btn btn-ghost btn-xs"
              onClick={() => setEditingTournamentId(null)}
            >
              <X size={13} />
            </button>
          </div>
          <div className="row-3">
            <label className="field">
              <span>Tournament Name</span>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Format</span>
              <select
                value={editFormat}
                onChange={(e) => {
                  const fmt = e.target.value as CricketFormat;
                  setEditFormat(fmt);
                  setEditOvers(FORMAT_OVERS[fmt]);
                }}
              >
                <option value="T10">T10</option>
                <option value="T20">T20</option>
                <option value="ODI">ODI</option>
                <option value="CUSTOM">Custom</option>
              </select>
            </label>
            <label className="field">
              <span>Overs</span>
              <input
                type="number"
                min={0}
                max={90}
                value={editOvers}
                onChange={(e) => setEditOvers(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
          </div>
          <div className="row-2 mt-sm">
            <label className="field">
              <span>Tournament Type</span>
              <select
                value={editStructure}
                onChange={(e) => {
                  const st = e.target.value as TournamentStructure;
                  setEditStructure(st);
                  const valid =
                    st === 'friendly'
                      ? [2]
                      : st === 'knockout'
                      ? KNOCKOUT_TEAM_COUNTS
                      : LEAGUE_TEAM_COUNTS;
                  if (!valid.includes(editMaxTeams)) {
                    setEditMaxTeams(valid[0]);
                  }
                }}
              >
                <option value="friendly">Quick Match (2 Teams)</option>
                <option value="league">League (Round Robin)</option>
                <option value="knockout">Knockout</option>
              </select>
            </label>
            {editStructure === 'league' ? (
              <label className="field">
                <span>Round Robin (Times)</span>
                <select
                  value={editRoundRobin}
                  onChange={(e) => setEditRoundRobin(Number(e.target.value) as RoundRobinCount)}
                >
                  <option value={1}>1 Time</option>
                  <option value={2}>2 Times</option>
                </select>
              </label>
            ) : (
              <div className="field" style={{ justifyContent: 'flex-end' }}>
                <span className="muted-note">
                  {editStructure === 'friendly'
                    ? 'Friendly 2-team quick match'
                    : 'Loser in each match is knocked out'}
                </span>
              </div>
            )}
          </div>
          <div className="row-2 mt-sm">
            <label className="field">
              <span>Total Teams Allowed</span>
              <select
                value={editMaxTeams}
                disabled={editStructure === 'friendly'}
                onChange={(e) => setEditMaxTeams(Number(e.target.value))}
              >
                {(editStructure === 'friendly'
                  ? [2]
                  : editStructure === 'knockout'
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
                value={editPlayersPerTeam}
                onChange={(e) => setEditPlayersPerTeam(Number(e.target.value))}
              >
                {PLAYER_COUNT_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n} Players
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="row-between mt-sm">
            <label className="field" style={{ flex: 1 }}>
              <span>Venue</span>
              <input
                type="text"
                value={editVenue}
                onChange={(e) => setEditVenue(e.target.value)}
              />
            </label>
            <div className="mini-btns" style={{ alignSelf: 'flex-end' }}>
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => setEditingTournamentId(null)}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary btn-sm"
                disabled={!editName.trim()}
                onClick={() => saveEdit(selectedTournament)}
              >
                <Check size={14} /> Save
              </button>
            </div>
          </div>
        </div>
      )}

      {stats && (
        <>
          {/* Summary KPI Row */}
          <div className="kpi-grid">
            <div className="kpi-card kpi-orange">
              <div className="kpi-label"><Flame size={14} /> Most Runs</div>
              {topBatter ? (
                <>
                  <div className="kpi-value">{topBatter.runs} Runs</div>
                  <div className="kpi-sub">
                    {topBatter.playerName} ({topBatter.teamShort}) • {topBatter.innings} Inn • SR{' '}
                    {topBatter.balls > 0 ? ((topBatter.runs / topBatter.balls) * 100).toFixed(1) : '0.0'}
                  </div>
                </>
              ) : (
                <div className="kpi-empty">No batting data yet</div>
              )}
            </div>

            <div className="kpi-card kpi-purple">
              <div className="kpi-label"><Target size={14} /> Most Wickets</div>
              {topBowler ? (
                <>
                  <div className="kpi-value">{topBowler.wickets} Wkts</div>
                  <div className="kpi-sub">
                    {topBowler.playerName} ({topBowler.teamShort}) • {formatOvers(topBowler.balls)} ov • Econ{' '}
                    {topBowler.balls > 0 ? (topBowler.runs / (topBowler.balls / 6)).toFixed(2) : '0.00'}
                  </div>
                </>
              ) : (
                <div className="kpi-empty">No bowling data yet</div>
              )}
            </div>

            <div className="kpi-card kpi-blue">
              <div className="kpi-label"><Award size={14} /> Highest Score</div>
              {topScore && topScore.highest >= 0 ? (
                <>
                  <div className="kpi-value">
                    {topScore.highest}
                    {topScore.highestNotOut ? '*' : ''}
                  </div>
                  <div className="kpi-sub">
                    {topScore.playerName} ({topScore.teamShort})
                  </div>
                </>
              ) : (
                <div className="kpi-empty">No innings yet</div>
              )}
            </div>

            <div className="kpi-card kpi-green">
              <div className="kpi-label"><BarChart3 size={14} /> Best Bowling &amp; Sixes</div>
              <div className="kpi-value">
                {topBowlFig && topBowlFig.bestWickets >= 0
                  ? `${topBowlFig.bestWickets}-${topBowlFig.bestRuns}`
                  : '0-0'}{' '}
                • {stats.totalSixes} Sixes
              </div>
              <div className="kpi-sub">
                {topBowlFig ? `${topBowlFig.playerName}` : '—'} • Total {stats.totalRuns} runs, {stats.totalFours} fours
              </div>
            </div>
          </div>

          {/* Leaderboards: Most Runs & Most Wickets */}
          <div className="mt-two-col">
            <div className="card">
              <div className="card-header">
                <span><Flame size={14} /> Most Runs Leaderboard</span>
                <span className="muted-note">
                  {topSixer && topSixer.sixes > 0 ? `Most 6s: ${topSixer.playerName} (${topSixer.sixes})` : ''}
                </span>
              </div>
              {stats.mostRuns.length === 0 ? (
                <p className="muted-note">Score runs in a match to see the Most Runs leaderboard.</p>
              ) : (
                <div className="table-wrap">
                  <table className="stats-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Player</th>
                        <th>Team</th>
                        <th>Inn</th>
                        <th>Runs</th>
                        <th>HS</th>
                        <th>SR</th>
                        <th>4s</th>
                        <th>6s</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.mostRuns.slice(0, 20).map((b, i) => {
                        const sr = b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(1) : '0.0';
                        return (
                          <tr key={b.playerId}>
                            <td>{i + 1}</td>
                            <td className="td-bold">{b.playerName}</td>
                            <td>
                              <span
                                className="team-pill"
                                style={{ backgroundColor: b.teamColor }}
                              >
                                {b.teamShort}
                              </span>
                            </td>
                            <td>{b.innings}</td>
                            <td className="td-accent">{b.runs}</td>
                            <td>
                              {b.highest >= 0 ? `${b.highest}${b.highestNotOut ? '*' : ''}` : '-'}
                            </td>
                            <td>{sr}</td>
                            <td>{b.fours}</td>
                            <td>{b.sixes}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <span><Target size={14} /> Most Wickets Leaderboard</span>
              </div>
              {stats.mostWickets.length === 0 ? (
                <p className="muted-note">Bowl overs in a match to see the Most Wickets leaderboard.</p>
              ) : (
                <div className="table-wrap">
                  <table className="stats-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Player</th>
                        <th>Team</th>
                        <th>Inn</th>
                        <th>Ov</th>
                        <th>Runs</th>
                        <th>Wkts</th>
                        <th>Econ</th>
                        <th>Best</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.mostWickets.slice(0, 20).map((bw, i) => {
                        const econ =
                          bw.balls > 0 ? (bw.runs / (bw.balls / 6)).toFixed(2) : '0.00';
                        return (
                          <tr key={bw.playerId}>
                            <td>{i + 1}</td>
                            <td className="td-bold">{bw.playerName}</td>
                            <td>
                              <span
                                className="team-pill"
                                style={{ backgroundColor: bw.teamColor }}
                              >
                                {bw.teamShort}
                              </span>
                            </td>
                            <td>{bw.innings}</td>
                            <td>{formatOvers(bw.balls)}</td>
                            <td>{bw.runs}</td>
                            <td className="td-accent">{bw.wickets}</td>
                            <td>{econ}</td>
                            <td>
                              {bw.bestWickets >= 0 ? `${bw.bestWickets}-${bw.bestRuns}` : '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Points Table (League only) & Match History */}
          <div
            className={
              selectedTournament.structure === 'knockout' ||
              selectedTournament.structure === 'friendly'
                ? 'panel-stack'
                : 'mt-two-col'
            }
          >
            {selectedTournament.structure !== 'knockout' &&
              selectedTournament.structure !== 'friendly' && (
              <div className="card">
                <div className="card-header">
                  <span><Shield size={14} /> Team Standings &amp; Points Table</span>
                  <span className="muted-note">{stats.completedMatchesCount} Completed Matches</span>
                </div>
                {stats.standings.length === 0 ? (
                  <p className="muted-note">Add teams in the tournament to view standings.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="stats-table">
                      <thead>
                        <tr>
                          <th>Team</th>
                          <th>P</th>
                          <th>W</th>
                          <th>L</th>
                          <th>T</th>
                          <th>Pts</th>
                          <th>NRR</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stats.standings.map((st) => {
                          const forRate = st.ballsFor > 0 ? st.runsFor / (st.ballsFor / 6) : 0;
                          const agRate =
                            st.ballsAgainst > 0 ? st.runsAgainst / (st.ballsAgainst / 6) : 0;
                          const nrr = (forRate - agRate).toFixed(2);
                          return (
                            <tr key={st.team.id}>
                              <td className="td-bold">
                                <span
                                  className="team-dot"
                                  style={{ backgroundColor: st.team.primaryColor, marginRight: 6 }}
                                />
                                {st.team.name}
                              </td>
                              <td>{st.played}</td>
                              <td>{st.won}</td>
                              <td>{st.lost}</td>
                              <td>{st.tied}</td>
                              <td className="td-accent">{st.points}</td>
                              <td>{Number(nrr) > 0 ? `+${nrr}` : nrr}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="card">
              <div className="card-header">
                <span><Calendar size={14} /> Saved Match Results ({stats.savedMatches.length})</span>
              </div>
              {stats.savedMatches.length === 0 ? (
                <p className="muted-note">
                  Use <strong>Finish &amp; Save Match to My Tournaments</strong> in the Score tab when a match ends to archive results here.
                </p>
              ) : (
                <div className="match-history-list">
                  {stats.savedMatches.map((m) => (
                    <div key={m.id} className="match-history-item">
                      <div>
                        <div className="mh-title">
                          {m.teamAName} vs {m.teamBName}
                          {m.matchStage && <span className="mh-stage"> • {m.matchStage}</span>}
                        </div>
                        <div className="mh-scores">
                          {m.innings1 && (
                            <span>
                              1st Inn: {m.innings1.runs}/{m.innings1.wickets} ({formatOvers(m.innings1.legalBalls)})
                            </span>
                          )}
                          {m.innings2 && (
                            <span>
                              {' '}• 2nd Inn: {m.innings2.runs}/{m.innings2.wickets} ({formatOvers(m.innings2.legalBalls)})
                            </span>
                          )}
                        </div>
                        <div className="mh-result">{m.resultText}</div>
                      </div>
                      <button
                        className="btn btn-ghost btn-xs"
                        title="Delete Saved Match"
                        onClick={() => onDeleteMatchRecord(selectedTournament.id, m.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Registered Teams & Squads Overview */}
          <div className="card">
            <div className="card-header">
              <span><Users size={14} /> Teams &amp; Squads ({selectedTournament.teams.length})</span>
            </div>
            {selectedTournament.teams.length === 0 ? (
              <p className="muted-note">No teams registered in this tournament yet.</p>
            ) : (
              <div className="squads-overview-grid">
                {selectedTournament.teams.map((team) => {
                  const isKnockedOut =
                    selectedTournament.structure === 'knockout' && eliminatedSet.has(team.id);
                  return (
                    <div
                      key={team.id}
                      className="squad-overview-card"
                      style={{
                        borderTopColor: team.primaryColor,
                        opacity: isKnockedOut ? 0.72 : 1
                      }}
                    >
                      <div className="squad-overview-head" style={{ justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {team.logoDataUrl ? (
                            <img
                              src={team.logoDataUrl}
                              alt={team.shortName}
                              className="team-logo-thumb"
                            />
                          ) : (
                            <span
                              className="team-badge-preview"
                              style={{ backgroundColor: team.primaryColor }}
                            >
                              {team.shortName}
                            </span>
                          )}
                          <div>
                            <div className="td-bold">{team.name}</div>
                            <div className="muted-note">
                              {team.shortName} • {team.players.length} Players
                            </div>
                          </div>
                        </div>
                        {selectedTournament.structure === 'knockout' && (
                          <span
                            className={`status-pill ${
                              isKnockedOut ? 'status-live' : 'status-ok'
                            }`}
                          >
                            {isKnockedOut ? 'KNOCKED OUT' : 'ACTIVE'}
                          </span>
                        )}
                      </div>
                    <div className="squad-players-chips">
                      {team.players.length === 0 ? (
                        <span className="muted-note">No players added</span>
                      ) : (
                        team.players.map((p) => (
                          <span key={p.id} className="squad-player-chip">
                            {p.name}
                            {p.isCaptain ? ' (C)' : ''} • {p.role}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
