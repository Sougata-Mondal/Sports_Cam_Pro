import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  Flame,
  Plus,
  Shield,
  Target,
  Trash2,
  Trophy,
  Users,
  Video
} from 'lucide-react';
import {
  CricketMatchState,
  CricketTeam,
  CricketTournament,
  InningsSnapshot
} from '../types/cricket';
import { formatOvers } from '../utils/canvasScoreboard';

interface MyTournamentsSectionProps {
  tournaments: CricketTournament[];
  activeTournamentId: string;
  activeMatch: CricketMatchState | null;
  onSelectTournamentForStudio: (tournamentId: string) => void;
  onDeleteMatchRecord: (tournamentId: string, matchId: string) => void;
  onBackToStudio: () => void;
  onGoToCreateTournament: () => void;
}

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
  targetTournamentIds: Set<string>
): Array<{ tournamentId: string; snapshot: InningsSnapshot }> {
  if (!match || !targetTournamentIds.has(match.tournamentId)) return [];
  const list: Array<{ tournamentId: string; snapshot: InningsSnapshot }> = [];
  if (match.firstInnings) {
    list.push({ tournamentId: match.tournamentId, snapshot: match.firstInnings });
  }
  if (
    match.innings.runs > 0 ||
    match.innings.wickets > 0 ||
    match.innings.legalBalls > 0 ||
    Object.keys(match.innings.batterStats).length > 0
  ) {
    list.push({
      tournamentId: match.tournamentId,
      snapshot: {
        battingTeamId: match.innings.battingTeamId,
        bowlingTeamId: match.innings.bowlingTeamId,
        runs: match.innings.runs,
        wickets: match.innings.wickets,
        legalBalls: match.innings.legalBalls,
        batterStats: match.innings.batterStats,
        bowlerStats: match.innings.bowlerStats
      }
    });
  }
  return list;
}

export const MyTournamentsSection: React.FC<MyTournamentsSectionProps> = ({
  tournaments,
  activeTournamentId,
  activeMatch,
  onSelectTournamentForStudio,
  onDeleteMatchRecord,
  onBackToStudio,
  onGoToCreateTournament
}) => {
  const [selectedScope, setSelectedScope] = useState<string>(
    activeTournamentId || 'ALL'
  );
  const [includeLiveMatch, setIncludeLiveMatch] = useState(true);

  const scopedTournaments = useMemo(() => {
    if (selectedScope === 'ALL') return tournaments;
    const found = tournaments.find((t) => t.id === selectedScope);
    return found ? [found] : tournaments;
  }, [tournaments, selectedScope]);

  const stats = useMemo(() => {
    const teamLookup = new Map<string, CricketTeam>();
    const playerLookup = new Map<string, { name: string; team: CricketTeam }>();
    const tournamentIds = new Set<string>();

    scopedTournaments.forEach((tour) => {
      tournamentIds.add(tour.id);
      tour.teams.forEach((team) => {
        teamLookup.set(team.id, team);
        team.players.forEach((p) => {
          playerLookup.set(p.id, { name: p.name, team });
        });
      });
    });

    const battersMap = new Map<string, AggregatedBatter>();
    const bowlersMap = new Map<string, AggregatedBowler>();
    const standingsMap = new Map<string, TeamStanding>();

    scopedTournaments.forEach((tour) => {
      tour.teams.forEach((team) => {
        if (!standingsMap.has(team.id)) {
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
        }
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

    const allSavedMatches = scopedTournaments.flatMap((t) =>
      (t.matches || []).map((m) => ({ ...m, tournamentName: t.name }))
    );

    allSavedMatches.forEach((m) => {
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
      const liveList = buildLiveInningsList(activeMatch, tournamentIds);
      liveList.forEach(({ snapshot }) => processInningsSnapshot(snapshot));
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
      savedMatches: allSavedMatches.reverse()
    };
  }, [scopedTournaments, activeMatch, includeLiveMatch]);

  const topBatter = stats.mostRuns[0];
  const topBowler = stats.mostWickets[0];
  const topScore = stats.highestScores[0];
  const topBowlFig = stats.bestBowling[0];
  const topSixer = stats.mostSixes[0];

  return (
    <div className="my-tournaments-page">
      {/* Header Bar */}
      <div className="mt-header">
        <div>
          <h1 className="mt-title">
            <Trophy size={22} /> My Tournaments &amp; Player Stats
          </h1>
          <p className="mt-subtitle">
            All tournaments data, Most Runs, Most Wickets, Points Table &amp; Match Results
          </p>
        </div>
        <div className="mt-header-actions">
          <label className="toggle-inline">
            <input
              type="checkbox"
              checked={includeLiveMatch}
              onChange={(e) => setIncludeLiveMatch(e.target.checked)}
            />
            Include Live Match Stats
          </label>
          <button className="btn btn-secondary btn-sm" onClick={onGoToCreateTournament}>
            <Plus size={14} /> Manage / New Tournament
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
            Create your first cricket tournament, add teams with logos &amp; player rosters, and play matches to see Most Runs, Most Wickets, and full leaderboards here.
          </p>
          <button className="btn btn-primary btn-sm mt-sm" onClick={onGoToCreateTournament}>
            <Plus size={14} /> Create First Tournament
          </button>
        </div>
      ) : (
        <>
          {/* Tournament Cards Strip */}
          <div className="tour-cards-grid">
            <button
              className={`tour-select-card ${selectedScope === 'ALL' ? 'tour-card-active' : ''}`}
              onClick={() => setSelectedScope('ALL')}
            >
              <div className="tour-card-top">
                <span className="tour-card-name">All Tournaments</span>
                <span className="sport-badge">{tournaments.length} Total</span>
              </div>
              <div className="tour-card-meta">Combined leaderboard &amp; match archive</div>
            </button>

            {tournaments.map((t) => {
              const matchCount = (t.matches || []).length;
              const playerCount = t.teams.reduce((sum, tm) => sum + tm.players.length, 0);
              const isLiveHere = activeMatch?.tournamentId === t.id;
              return (
                <div
                  key={t.id}
                  className={`tour-select-card ${selectedScope === t.id ? 'tour-card-active' : ''}`}
                  onClick={() => setSelectedScope(t.id)}
                >
                  <div className="tour-card-top">
                    <span className="tour-card-name">{t.name}</span>
                    <span className="sport-badge">
                      {t.format} ({t.oversPerInnings}ov)
                    </span>
                  </div>
                  <div className="tour-card-meta">
                    {t.teams.length} Teams • {playerCount} Players • {matchCount} Saved Matches
                    {isLiveHere && <span className="live-mini-tag"> • LIVE</span>}
                  </div>
                  <div className="tour-card-actions">
                    <button
                      className="btn btn-secondary btn-xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTournamentForStudio(t.id);
                      }}
                    >
                      Open in Studio
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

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
                      {stats.mostRuns.slice(0, 15).map((b, i) => {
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
                      {stats.mostWickets.slice(0, 15).map((bw, i) => {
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

          {/* Points Table & Match History */}
          <div className="mt-two-col">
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
                        onClick={() => onDeleteMatchRecord(m.tournamentId, m.id)}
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
              <span><Users size={14} /> Tournament Teams &amp; Squads</span>
            </div>
            <div className="squads-overview-grid">
              {scopedTournaments.flatMap((tour) =>
                tour.teams.map((team) => (
                  <div
                    key={`${tour.id}-${team.id}`}
                    className="squad-overview-card"
                    style={{ borderTopColor: team.primaryColor }}
                  >
                    <div className="squad-overview-head">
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
                          {tour.name} • {team.players.length} Players
                        </div>
                      </div>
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
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
