import React from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Flag,
  LayoutGrid,
  RotateCcw,
  Undo2
} from 'lucide-react';
import {
  BallEvent,
  CricketMatchState,
  CricketTeam,
  OverlayConfig
} from '../types/cricket';
import { formatOvers } from '../utils/canvasScoreboard';
import { SoundCue } from '../utils/soundEffects';

interface CricketScoringPanelProps {
  match: CricketMatchState | null;
  teamA: CricketTeam | null;
  teamB: CricketTeam | null;
  overlay: OverlayConfig;
  setOverlay: React.Dispatch<React.SetStateAction<OverlayConfig>>;
  onUpdateMatch: (updater: (prev: CricketMatchState) => CricketMatchState) => void;
  onFinishMatch: (winnerTeamId: string | undefined, resultText: string) => void;
  onGoToTeams: () => void;
  onTriggerBanner: (
    text: string,
    subtext: string,
    color: string,
    variant?: 'scorecard-swipe' | 'top'
  ) => void;
  onTriggerSfx: (cue: SoundCue) => void;
}

export const CricketScoringPanel: React.FC<CricketScoringPanelProps> = ({
  match,
  teamA,
  teamB,
  overlay,
  setOverlay,
  onUpdateMatch,
  onFinishMatch,
  onGoToTeams,
  onTriggerBanner,
  onTriggerSfx
}) => {
  if (!match || !teamA || !teamB) {
    return (
      <div className="panel-stack">
        <div className="card">
          <div className="card-header">
            <span>No Active Match</span>
          </div>
          <p className="muted-note">
            Create a tournament, add your teams and player names, then load a match to start live scoring.
          </p>
          <button className="btn btn-primary btn-sm mt-sm" onClick={onGoToTeams}>
            Go to Teams &amp; Tournament Setup
          </button>
        </div>
      </div>
    );
  }

  const batTeam = match.innings.battingTeamId === teamA.id ? teamA : teamB;
  const bowlTeam = match.innings.bowlingTeamId === teamA.id ? teamA : teamB;

  const oversFloat = match.innings.legalBalls / 6;
  const crr = oversFloat > 0 ? (match.innings.runs / oversFloat).toFixed(2) : '0.00';

  const recordBall = (opts: {
    label: string;
    runsToTeam: number;
    runsToBatter: number;
    runsToBowler: number;
    isLegalBall: boolean;
    isWicket?: boolean;
    extraType?: 'wide' | 'noball' | 'bye';
  }) => {
    const isWicket = Boolean(opts.isWicket);
    const wasFour = opts.runsToBatter === 4;
    const wasSix = opts.runsToBatter === 6;

    const strikerPlayer = batTeam.players.find((p) => p.id === match.innings.strikerId);
    const prevBatterRuns = match.innings.batterStats[match.innings.strikerId]?.runs ?? 0;
    const nextBatterRuns = prevBatterRuns + opts.runsToBatter;

    onUpdateMatch((prev) => {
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

      const nextBatter = {
        ...curBatter,
        runs: curBatter.runs + opts.runsToBatter,
        balls: curBatter.balls + (opts.isLegalBall ? 1 : 0),
        fours: curBatter.fours + (wasFour ? 1 : 0),
        sixes: curBatter.sixes + (wasSix ? 1 : 0),
        isOut: isWicket ? true : curBatter.isOut
      };

      const nextBowler = {
        ...curBowler,
        balls: curBowler.balls + (opts.isLegalBall ? 1 : 0),
        runs: curBowler.runs + opts.runsToBowler,
        wickets: curBowler.wickets + (isWicket ? 1 : 0)
      };

      const nextLegalBalls = inn.legalBalls + (opts.isLegalBall ? 1 : 0);
      const overCompleted = opts.isLegalBall && nextLegalBalls > 0 && nextLegalBalls % 6 === 0;

      // Rotate strike on odd batter/bye runs, then rotate again if over completed
      let nextStriker = strikerId;
      let nextNonStriker = nonStrikerId;
      if (opts.runsToBatter % 2 === 1 || (opts.extraType === 'bye' && opts.runsToTeam % 2 === 1)) {
        [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      }
      if (overCompleted) {
        [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      }

      // If wicket, try auto-picking next available batter who hasn't batted/isn't out
      if (isWicket) {
        const nextBat = batTeam.players.find(
          (p) =>
            p.id !== strikerId &&
            p.id !== nonStrikerId &&
            !inn.batterStats[p.id]?.isOut
        );
        if (nextBat) {
          nextStriker = nextBat.id;
        }
      }

      const event: BallEvent = {
        label: opts.label,
        runsToTeam: opts.runsToTeam,
        runsToBatter: opts.runsToBatter,
        runsToBowler: opts.runsToBowler,
        isLegalBall: opts.isLegalBall,
        isWicket,
        strikerId,
        nonStrikerId,
        bowlerId,
        wasFour,
        wasSix
      };

      return {
        ...prev,
        innings: {
          ...inn,
          runs: inn.runs + opts.runsToTeam,
          wickets: Math.min(10, inn.wickets + (isWicket ? 1 : 0)),
          legalBalls: nextLegalBalls,
          extras: {
            wides: inn.extras.wides + (opts.extraType === 'wide' ? opts.runsToTeam : 0),
            noBalls: inn.extras.noBalls + (opts.extraType === 'noball' ? 1 : 0),
            byes: inn.extras.byes + (opts.extraType === 'bye' ? opts.runsToTeam : 0)
          },
          strikerId: nextStriker,
          nonStrikerId: nextNonStriker,
          recentBalls: [...inn.recentBalls.slice(-17), opts.label],
          batterStats: {
            ...inn.batterStats,
            [strikerId]: nextBatter
          },
          bowlerStats: {
            ...inn.bowlerStats,
            [bowlerId]: nextBowler
          },
          history: [...inn.history, event]
        }
      };
    });

    if (isWicket) {
      onTriggerBanner(
        'WICKET!',
        `${strikerPlayer?.name || 'Batter'} is OUT!`,
        '#dc2626',
        'scorecard-swipe'
      );
    } else if (wasSix) {
      onTriggerBanner(
        'MAXIMUM SIX!',
        `${strikerPlayer?.name || 'Batter'} clears the rope!`,
        '#16a34a',
        'scorecard-swipe'
      );
    } else if (wasFour) {
      onTriggerBanner(
        'FOUR RUNS!',
        `${strikerPlayer?.name || 'Batter'} finds the boundary!`,
        '#0284c7',
        'scorecard-swipe'
      );
    } else if (prevBatterRuns < 50 && nextBatterRuns >= 50) {
      onTriggerBanner('FIFTY!', `${strikerPlayer?.name || 'Batter'} reaches 50!`, '#f59e0b');
      onTriggerSfx('chime');
    } else if (prevBatterRuns < 100 && nextBatterRuns >= 100) {
      onTriggerBanner('CENTURY!', `${strikerPlayer?.name || 'Batter'} scores 100!`, '#f59e0b');
      onTriggerSfx('horn');
    }
  };

  const undoLastBall = () => {
    onUpdateMatch((prev) => {
      const inn = prev.innings;
      if (inn.history.length === 0) return prev;
      const last = inn.history[inn.history.length - 1];

      const bStat = inn.batterStats[last.strikerId];
      const bowlStat = inn.bowlerStats[last.bowlerId];

      const nextBatterStats = { ...inn.batterStats };
      if (bStat) {
        nextBatterStats[last.strikerId] = {
          ...bStat,
          runs: Math.max(0, bStat.runs - last.runsToBatter),
          balls: Math.max(0, bStat.balls - (last.isLegalBall ? 1 : 0)),
          fours: Math.max(0, bStat.fours - (last.wasFour ? 1 : 0)),
          sixes: Math.max(0, bStat.sixes - (last.wasSix ? 1 : 0)),
          isOut: last.isWicket ? false : bStat.isOut
        };
      }

      const nextBowlerStats = { ...inn.bowlerStats };
      if (bowlStat) {
        nextBowlerStats[last.bowlerId] = {
          ...bowlStat,
          balls: Math.max(0, bowlStat.balls - (last.isLegalBall ? 1 : 0)),
          runs: Math.max(0, bowlStat.runs - last.runsToBowler),
          wickets: Math.max(0, bowlStat.wickets - (last.isWicket ? 1 : 0))
        };
      }

      return {
        ...prev,
        innings: {
          ...inn,
          runs: Math.max(0, inn.runs - last.runsToTeam),
          wickets: Math.max(0, inn.wickets - (last.isWicket ? 1 : 0)),
          legalBalls: Math.max(0, inn.legalBalls - (last.isLegalBall ? 1 : 0)),
          strikerId: last.strikerId,
          nonStrikerId: last.nonStrikerId,
          bowlerId: last.bowlerId,
          recentBalls: inn.recentBalls.slice(0, -1),
          batterStats: nextBatterStats,
          bowlerStats: nextBowlerStats,
          history: inn.history.slice(0, -1)
        }
      };
    });
  };

  const startSecondInnings = () => {
    const summary = `${batTeam.shortName} ${match.innings.runs}/${match.innings.wickets} (${formatOvers(match.innings.legalBalls)})`;
    const newTarget = match.innings.runs + 1;
    const newBatTeam = bowlTeam;
    const newBowlTeam = batTeam;

    onUpdateMatch((prev) => ({
      ...prev,
      inningsNumber: 2,
      targetRuns: newTarget,
      firstInningsSummary: summary,
      firstInnings: {
        battingTeamId: prev.innings.battingTeamId,
        bowlingTeamId: prev.innings.bowlingTeamId,
        runs: prev.innings.runs,
        wickets: prev.innings.wickets,
        legalBalls: prev.innings.legalBalls,
        batterStats: prev.innings.batterStats,
        bowlerStats: prev.innings.bowlerStats
      },
      matchStatusText: `TARGET ${newTarget}`,
      innings: {
        battingTeamId: newBatTeam.id,
        bowlingTeamId: newBowlTeam.id,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extras: { wides: 0, noBalls: 0, byes: 0 },
        strikerId: newBatTeam.players[0]?.id || '',
        nonStrikerId: newBatTeam.players[1]?.id || newBatTeam.players[0]?.id || '',
        bowlerId:
          newBowlTeam.players.find((p) => p.role === 'BOWL')?.id ||
          newBowlTeam.players[newBowlTeam.players.length - 1]?.id ||
          '',
        recentBalls: [],
        batterStats: {},
        bowlerStats: {},
        history: []
      }
    }));
    onTriggerBanner('2ND INNINGS', `${newBatTeam.name} need ${newTarget} runs to win`, '#38bdf8');
  };

  return (
    <div className="panel-stack">
      {/* Live Score Summary */}
      <div className="card card-accent">
        <div className="cricket-score-hero" style={{ borderLeftColor: batTeam.primaryColor }}>
          <div>
            <div className="hero-team">
              {batTeam.name} <span className="hero-vs">vs {bowlTeam.shortName}</span>
            </div>
            <div className="hero-meta">
              {match.tournamentName} • {match.matchStage} • CRR {crr}
              {match.targetRuns > 0 && ` • Need ${Math.max(0, match.targetRuns - match.innings.runs)} runs`}
            </div>
          </div>
          <div className="hero-figures">
            <div className="hero-runs">
              {match.innings.runs}/{match.innings.wickets}
            </div>
            <div className="hero-overs">
              {formatOvers(match.innings.legalBalls)} / {match.maxOvers} OV
            </div>
          </div>
        </div>
      </div>

      {/* Active Batters & Bowler Selectors */}
      <div className="card">
        <div className="card-header">
          <span>Active Crease Players</span>
          <button
            className="btn btn-ghost btn-xs"
            onClick={() =>
              onUpdateMatch((p) => ({
                ...p,
                innings: {
                  ...p.innings,
                  strikerId: p.innings.nonStrikerId,
                  nonStrikerId: p.innings.strikerId
                }
              }))
            }
          >
            <ArrowLeftRight size={12} /> Swap Strike
          </button>
        </div>

        <div className="row-2">
          <label className="field">
            <span>Striker * ({batTeam.shortName})</span>
            <select
              value={match.innings.strikerId}
              onChange={(e) =>
                onUpdateMatch((p) => ({
                  ...p,
                  innings: { ...p.innings, strikerId: e.target.value }
                }))
              }
            >
              {batTeam.players.map((p) => {
                const st = match.innings.batterStats[p.id];
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} {st ? `(${st.runs}/${st.balls}${st.isOut ? ' OUT' : ''})` : ''}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="field">
            <span>Non-Striker ({batTeam.shortName})</span>
            <select
              value={match.innings.nonStrikerId}
              onChange={(e) =>
                onUpdateMatch((p) => ({
                  ...p,
                  innings: { ...p.innings, nonStrikerId: e.target.value }
                }))
              }
            >
              {batTeam.players.map((p) => {
                const st = match.innings.batterStats[p.id];
                return (
                  <option key={p.id} value={p.id}>
                    {p.name} {st ? `(${st.runs}/${st.balls}${st.isOut ? ' OUT' : ''})` : ''}
                  </option>
                );
              })}
            </select>
          </label>
        </div>

        <label className="field mt-sm">
          <span>Current Bowler ({bowlTeam.shortName})</span>
          <select
            value={match.innings.bowlerId}
            onChange={(e) =>
              onUpdateMatch((p) => ({
                ...p,
                innings: { ...p.innings, bowlerId: e.target.value }
              }))
            }
          >
            {bowlTeam.players.map((p) => {
              const st = match.innings.bowlerStats[p.id];
              return (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.role}){st ? ` — ${st.wickets}-${st.runs} (${formatOvers(st.balls)})` : ''}
                </option>
              );
            })}
          </select>
        </label>
      </div>

      {/* Ball-by-Ball Scoring Pad */}
      <div className="card">
        <div className="card-header">
          <span>Ball-by-Ball Scoring</span>
          <button
            className="btn btn-ghost btn-xs"
            disabled={match.innings.history.length === 0}
            onClick={undoLastBall}
          >
            <Undo2 size={12} /> Undo Ball
          </button>
        </div>

        <div className="ball-grid">
          <button
            className="btn btn-secondary btn-sm"
            onClick={() =>
              recordBall({ label: '0', runsToTeam: 0, runsToBatter: 0, runsToBowler: 0, isLegalBall: true })
            }
          >
            Dot (0)
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() =>
              recordBall({ label: '1', runsToTeam: 1, runsToBatter: 1, runsToBowler: 1, isLegalBall: true })
            }
          >
            1 Run
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() =>
              recordBall({ label: '2', runsToTeam: 2, runsToBatter: 2, runsToBowler: 2, isLegalBall: true })
            }
          >
            2 Runs
          </button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() =>
              recordBall({ label: '3', runsToTeam: 3, runsToBatter: 3, runsToBowler: 3, isLegalBall: true })
            }
          >
            3 Runs
          </button>
          <button
            className="btn btn-primary btn-sm"
            onClick={() =>
              recordBall({ label: '4', runsToTeam: 4, runsToBatter: 4, runsToBowler: 4, isLegalBall: true })
            }
          >
            FOUR (4)
          </button>
          <button
            className="btn btn-primary btn-sm"
            onClick={() =>
              recordBall({ label: '6', runsToTeam: 6, runsToBatter: 6, runsToBowler: 6, isLegalBall: true })
            }
          >
            SIX (6)
          </button>
          <button
            className="btn btn-warning btn-sm"
            onClick={() =>
              recordBall({
                label: 'WD',
                runsToTeam: 1,
                runsToBatter: 0,
                runsToBowler: 1,
                isLegalBall: false,
                extraType: 'wide'
              })
            }
          >
            Wide (+1)
          </button>
          <button
            className="btn btn-warning btn-sm"
            onClick={() =>
              recordBall({
                label: 'NB',
                runsToTeam: 1,
                runsToBatter: 0,
                runsToBowler: 1,
                isLegalBall: false,
                extraType: 'noball'
              })
            }
          >
            No Ball (+1)
          </button>
          <button
            className="btn btn-danger btn-sm"
            onClick={() =>
              recordBall({
                label: 'W',
                runsToTeam: 0,
                runsToBatter: 0,
                runsToBowler: 0,
                isLegalBall: true,
                isWicket: true
              })
            }
          >
            WICKET!
          </button>
        </div>

        <div className="row-2 mt-sm">
          <button
            className="btn btn-secondary btn-xs"
            onClick={() =>
              recordBall({
                label: 'B1',
                runsToTeam: 1,
                runsToBatter: 0,
                runsToBowler: 0,
                isLegalBall: true,
                extraType: 'bye'
              })
            }
          >
            Bye / LB (+1)
          </button>
          <button
            className="btn btn-secondary btn-xs"
            onClick={() =>
              recordBall({
                label: 'NB+4',
                runsToTeam: 5,
                runsToBatter: 4,
                runsToBowler: 5,
                isLegalBall: false,
                extraType: 'noball'
              })
            }
          >
            No Ball + 4 (5)
          </button>
        </div>

        <div className="recent-balls-strip mt-sm">
          <span>Recent:</span>
          {match.innings.recentBalls.slice(-8).map((b, i) => (
            <span
              key={i}
              className={`ball-pill ${
                b === 'W' ? 'ball-w' : b === '4' || b === '6' ? 'ball-b' : ''
              }`}
            >
              {b}
            </span>
          ))}
        </div>
      </div>

      {/* Broadcast Squad & Scorecard Overlay Cards */}
      <div className="card">
        <div className="card-header">
          <span><LayoutGrid size={14} /> On-Screen Squad & Scorecard</span>
        </div>
        <div className="chip-grid">
          <button
            className={`chip chip-sm ${overlay.showSquadCard === 'none' ? 'chip-active' : ''}`}
            onClick={() => setOverlay((p) => ({ ...p, showSquadCard: 'none' }))}
          >
            Hide Card
          </button>
          <button
            className={`chip chip-sm ${overlay.showSquadCard === 'teamA' ? 'chip-active' : ''}`}
            onClick={() => setOverlay((p) => ({ ...p, showSquadCard: 'teamA' }))}
          >
            {teamA.shortName} Squad
          </button>
          <button
            className={`chip chip-sm ${overlay.showSquadCard === 'teamB' ? 'chip-active' : ''}`}
            onClick={() => setOverlay((p) => ({ ...p, showSquadCard: 'teamB' }))}
          >
            {teamB.shortName} Squad
          </button>
          <button
            className={`chip chip-sm ${overlay.showSquadCard === 'matchSummary' ? 'chip-active' : ''}`}
            onClick={() => setOverlay((p) => ({ ...p, showSquadCard: 'matchSummary' }))}
          >
            Live Scorecard
          </button>
        </div>
      </div>

      {/* Innings Controls */}
      <div className="card">
        <div className="card-header">
          <span><Flag size={14} /> Innings Control</span>
        </div>
        <div className="row-2">
          <button className="btn btn-primary btn-xs" onClick={startSecondInnings}>
            Start 2nd Innings (Chase)
          </button>
          <button
            className="btn btn-secondary btn-xs"
            onClick={() =>
              onUpdateMatch((p) => ({
                ...p,
                innings: {
                  ...p.innings,
                  runs: 0,
                  wickets: 0,
                  legalBalls: 0,
                  extras: { wides: 0, noBalls: 0, byes: 0 },
                  recentBalls: [],
                  batterStats: {},
                  bowlerStats: {},
                  history: []
                }
              }))
            }
          >
            <RotateCcw size={12} /> Reset Innings
          </button>
        </div>
        <div className="row-2 mt-sm">
          <label className="field">
            <span>Max Overs</span>
            <input
              type="number"
              min={1}
              max={90}
              value={match.maxOvers}
              onChange={(e) =>
                onUpdateMatch((p) => ({ ...p, maxOvers: Math.max(1, Number(e.target.value) || 20) }))
              }
            />
          </label>
          <label className="field">
            <span>Target (0 = 1st Inn)</span>
            <input
              type="number"
              min={0}
              value={match.targetRuns}
              onChange={(e) =>
                onUpdateMatch((p) => ({
                  ...p,
                  targetRuns: Math.max(0, Number(e.target.value) || 0)
                }))
              }
            />
          </label>
        </div>
        <button
          className="btn btn-primary btn-sm mt-sm"
          style={{ width: '100%' }}
          onClick={() => {
            let winnerId: string | undefined;
            let resultText = `${batTeam.shortName} ${match.innings.runs}/${match.innings.wickets}`;
            if (match.inningsNumber === 2 && match.targetRuns > 0) {
              const firstRuns = match.targetRuns - 1;
              if (match.innings.runs >= match.targetRuns) {
                winnerId = batTeam.id;
                resultText = `${batTeam.name} won by ${Math.max(1, 10 - match.innings.wickets)} wickets`;
              } else if (match.innings.runs < firstRuns) {
                winnerId = bowlTeam.id;
                resultText = `${bowlTeam.name} won by ${firstRuns - match.innings.runs} runs`;
              } else {
                resultText = 'Match Tied';
              }
            }
            onFinishMatch(winnerId, resultText);
          }}
        >
          <CheckCircle2 size={14} /> Finish &amp; Save Match to My Tournaments
        </button>
      </div>
    </div>
  );
};
