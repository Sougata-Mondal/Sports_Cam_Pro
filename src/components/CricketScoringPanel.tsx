import React, { useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Flag,
  LayoutGrid,
  Play,
  RotateCcw,
  Undo2
} from 'lucide-react';
import {
  BallEvent,
  CricketMatchState,
  CricketTeam,
  InningsSnapshot,
  OverlayConfig,
  WicketType
} from '../types/cricket';
import { formatOvers } from '../utils/canvasScoreboard';
import {
  evaluateSecondInningsResult,
  formatWicketDismissal,
  getPlayingPlayersForTeam,
  isFirstInningsFinished
} from '../presets/cricketDefaults';
import { SoundCue } from '../utils/soundEffects';
import { WicketConfirmPayload, WicketTypeModal } from './WicketTypeModal';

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
  const [manualWinnerId, setManualWinnerId] = useState<'AUTO' | string>('AUTO');
  const [noBallRunTarget, setNoBallRunTarget] = useState<'batter' | 'extra'>('batter');
  const [showWicketModal, setShowWicketModal] = useState(false);

  if (!match || !teamA || !teamB) {
    return (
      <div className="panel-stack">
        <div className="card">
          <div className="card-header">
            <span>No Active Match</span>
          </div>
          <p className="muted-note">
            Create a tournament or quick match, add your teams and player names, then load a match to start live scoring.
          </p>
          <div className="row-2 mt-sm">
            <button className="btn btn-primary btn-sm" onClick={onGoToTeams}>
              Go to Teams &amp; Setup
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setOverlay((p) => ({
                  ...p,
                  hudMode: 'auto',
                  breakHeading: '',
                  breakSubheading: '',
                  previewMatchup: null
                }))
              }
            >
              Show Break HUD
            </button>
          </div>
        </div>
      </div>
    );
  }

  const batTeam = match.innings.battingTeamId === teamA.id ? teamA : teamB;
  const bowlTeam = match.innings.bowlingTeamId === teamA.id ? teamA : teamB;
  const activeBatPlayers = getPlayingPlayersForTeam(match, batTeam);
  const activeBowlPlayers = getPlayingPlayersForTeam(match, bowlTeam);
  const firstInningsDone = isFirstInningsFinished(match);
  const isInningsLocked = firstInningsDone || Boolean(match.resultMessage);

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
    outPlayerId?: string;
    wicketType?: WicketType;
    wicketTypeLabel?: string;
    dismissalText?: string;
    creditedBowlerWicket?: boolean;
  }) => {
    if (isInningsLocked) return;
    const isWicket = Boolean(opts.isWicket);
    const wasFour = opts.runsToBatter === 4;
    const wasSix = opts.runsToBatter === 6;

    const strikerPlayer = batTeam.players.find((p) => p.id === match.innings.strikerId);
    const outTargetId = isWicket ? opts.outPlayerId || match.innings.strikerId : '';
    const outPlayer = isWicket
      ? batTeam.players.find((p) => p.id === outTargetId) || strikerPlayer
      : undefined;
    const prevBatterRuns = match.innings.batterStats[match.innings.strikerId]?.runs ?? 0;
    const nextBatterRuns = prevBatterRuns + opts.runsToBatter;

    const nextTeamRuns = match.innings.runs + opts.runsToTeam;
    const nextTeamWickets = Math.min(
      match.maxWickets || 10,
      match.innings.wickets + (isWicket ? 1 : 0)
    );
    const nextTeamLegalBalls = match.innings.legalBalls + (opts.isLegalBall ? 1 : 0);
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

      const isBatterBallFaced = opts.isLegalBall || opts.extraType === 'noball';
      const resolvedOutId = isWicket ? opts.outPlayerId || strikerId : '';
      const bowlerGetsWicket = isWicket && opts.creditedBowlerWicket !== false;

      const nextBatter = {
        ...curBatter,
        runs: curBatter.runs + opts.runsToBatter,
        balls: curBatter.balls + (isBatterBallFaced ? 1 : 0),
        fours: curBatter.fours + (wasFour ? 1 : 0),
        sixes: curBatter.sixes + (wasSix ? 1 : 0),
        isOut: resolvedOutId === strikerId ? true : curBatter.isOut,
        dismissalText:
          resolvedOutId === strikerId ? opts.dismissalText || curBatter.dismissalText : curBatter.dismissalText
      };

      const nextBowler = {
        ...curBowler,
        balls: curBowler.balls + (opts.isLegalBall ? 1 : 0),
        runs: curBowler.runs + opts.runsToBowler,
        wickets: curBowler.wickets + (bowlerGetsWicket ? 1 : 0)
      };

      const nextLegalBalls = inn.legalBalls + (opts.isLegalBall ? 1 : 0);
      const overCompleted = opts.isLegalBall && nextLegalBalls > 0 && nextLegalBalls % 6 === 0;

      // Rotate strike on odd completed runs, then rotate again if over completed
      let nextStriker = strikerId;
      let nextNonStriker = nonStrikerId;
      const strikeSwapOnRuns =
        opts.extraType === 'wide'
          ? (opts.runsToTeam - 1) % 2 === 1
          : opts.extraType === 'noball'
          ? opts.runsToBatter > 0
            ? opts.runsToBatter % 2 === 1
            : (opts.runsToTeam - 1) % 2 === 1
          : opts.extraType === 'bye'
          ? opts.runsToTeam % 2 === 1
          : opts.runsToBatter % 2 === 1;
      if (strikeSwapOnRuns) {
        [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      }
      if (overCompleted) {
        [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
      }

      const updatedBatters = {
        ...inn.batterStats,
        [strikerId]: nextBatter
      };
      if (isWicket && resolvedOutId && resolvedOutId !== strikerId) {
        const prevOutStat = updatedBatters[resolvedOutId] || {
          playerId: resolvedOutId,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          isOut: false
        };
        updatedBatters[resolvedOutId] = {
          ...prevOutStat,
          isOut: true,
          dismissalText: opts.dismissalText || prevOutStat.dismissalText
        };
      }

      // If wicket, replace whichever crease slot holds the dismissed batter
      if (isWicket) {
        const nextBat = activeBatPlayers.find(
          (p) =>
            p.id !== strikerId &&
            p.id !== nonStrikerId &&
            p.id !== resolvedOutId &&
            !updatedBatters[p.id]?.isOut
        );
        if (nextBat) {
          if (resolvedOutId === nextNonStriker) {
            nextNonStriker = nextBat.id;
          } else {
            nextStriker = nextBat.id;
          }
        }
      }

      const addedWides = opts.extraType === 'wide' ? opts.runsToTeam : 0;
      const addedNoBalls = opts.extraType === 'noball' ? 1 : 0;
      const addedByes =
        opts.extraType === 'bye'
          ? opts.runsToTeam
          : opts.extraType === 'noball'
          ? Math.max(0, opts.runsToTeam - 1 - opts.runsToBatter)
          : 0;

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
        wasSix,
        extraWides: addedWides,
        extraNoBalls: addedNoBalls,
        extraByes: addedByes,
        outPlayerId: isWicket ? resolvedOutId : undefined,
        wicketType: opts.wicketType,
        dismissalText: opts.dismissalText,
        creditedBowlerWicket: isWicket ? bowlerGetsWicket : undefined
      };

      return {
        ...prev,
        phase: 'live',
        matchStatusText: autoResult ? autoResult.resultText.toUpperCase() : prev.matchStatusText,
        resultWinnerId: autoResult ? autoResult.winnerTeamId : prev.resultWinnerId,
        resultMessage: autoResult ? autoResult.resultText : prev.resultMessage,
        innings: {
          ...inn,
          runs: inn.runs + opts.runsToTeam,
          wickets: Math.min(prev.maxWickets || 10, inn.wickets + (isWicket ? 1 : 0)),
          legalBalls: nextLegalBalls,
          extras: {
            wides: inn.extras.wides + addedWides,
            noBalls: inn.extras.noBalls + addedNoBalls,
            byes: inn.extras.byes + addedByes
          },
          strikerId: nextStriker,
          nonStrikerId: nextNonStriker,
          recentBalls: [...inn.recentBalls.slice(-17), opts.label],
          batterStats: updatedBatters,
          bowlerStats: {
            ...inn.bowlerStats,
            [bowlerId]: nextBowler
          },
          history: [...inn.history, event]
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
      onTriggerBanner(
        isTie ? 'MATCH TIED!' : 'MATCH RESULT',
        stageResult,
        isTie ? '#f59e0b' : '#16a34a',
        'scorecard-swipe'
      );
    } else if (isWicket) {
      const outName = outPlayer?.name || 'Batter';
      const detail = opts.wicketTypeLabel
        ? `${outName} • ${opts.wicketTypeLabel}${opts.dismissalText ? ` (${opts.dismissalText})` : ''}`
        : `${outName} is OUT!`;
      onTriggerBanner('WICKET!', detail, '#dc2626', 'scorecard-swipe');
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
      const undoneOutId = last.isWicket ? last.outPlayerId || last.strikerId : '';
      if (bStat) {
        const wasNoBall =
          (last.extraNoBalls ?? 0) > 0 || last.label.toUpperCase().startsWith('NB');
        const wasBatterBallFaced = last.isLegalBall || wasNoBall;
        nextBatterStats[last.strikerId] = {
          ...bStat,
          runs: Math.max(0, bStat.runs - last.runsToBatter),
          balls: Math.max(0, bStat.balls - (wasBatterBallFaced ? 1 : 0)),
          fours: Math.max(0, bStat.fours - (last.wasFour ? 1 : 0)),
          sixes: Math.max(0, bStat.sixes - (last.wasSix ? 1 : 0)),
          isOut: undoneOutId === last.strikerId ? false : bStat.isOut,
          dismissalText: undoneOutId === last.strikerId ? undefined : bStat.dismissalText
        };
      }
      if (undoneOutId && undoneOutId !== last.strikerId && nextBatterStats[undoneOutId]) {
        nextBatterStats[undoneOutId] = {
          ...nextBatterStats[undoneOutId],
          isOut: false,
          dismissalText: undefined
        };
      }

      const nextBowlerStats = { ...inn.bowlerStats };
      if (bowlStat) {
        const undoBowlerWicket = last.isWicket && last.creditedBowlerWicket !== false;
        nextBowlerStats[last.bowlerId] = {
          ...bowlStat,
          balls: Math.max(0, bowlStat.balls - (last.isLegalBall ? 1 : 0)),
          runs: Math.max(0, bowlStat.runs - last.runsToBowler),
          wickets: Math.max(0, bowlStat.wickets - (undoBowlerWicket ? 1 : 0))
        };
      }

      const extraWides =
        last.extraWides ?? (last.label.toUpperCase().startsWith('WD') ? last.runsToTeam : 0);
      const extraNoBalls =
        last.extraNoBalls ?? (last.label.toUpperCase().startsWith('NB') ? 1 : 0);
      const extraByes =
        last.extraByes ??
        (!last.isWicket &&
        last.label.toUpperCase().startsWith('B') &&
        last.runsToBatter === 0 &&
        last.runsToBowler === 0 &&
        last.runsToTeam > 0
          ? last.runsToTeam
          : 0);

      const restoredStatus =
        prev.inningsNumber === 2 && prev.targetRuns > 0
          ? `${prev.superOverCount ? 'SUPER OVER • ' : ''}TARGET ${prev.targetRuns}`
          : `${prev.superOverCount ? 'SUPER OVER • ' : ''}1ST INNINGS`;

      return {
        ...prev,
        phase: 'live',
        matchStatusText: restoredStatus,
        resultWinnerId: undefined,
        resultMessage: undefined,
        innings: {
          ...inn,
          runs: Math.max(0, inn.runs - last.runsToTeam),
          wickets: Math.max(0, inn.wickets - (last.isWicket ? 1 : 0)),
          legalBalls: Math.max(0, inn.legalBalls - (last.isLegalBall ? 1 : 0)),
          extras: {
            wides: Math.max(0, inn.extras.wides - extraWides),
            noBalls: Math.max(0, inn.extras.noBalls - extraNoBalls),
            byes: Math.max(0, inn.extras.byes - extraByes)
          },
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
    setOverlay((p) => (p.activeBanner ? { ...p, activeBanner: null } : p));
  };

  const startSecondInnings = () => {
    const summary = `${batTeam.shortName} ${match.innings.runs}/${match.innings.wickets} (${formatOvers(match.innings.legalBalls)})`;
    const newTarget = match.innings.runs + 1;
    const newBatTeam = bowlTeam;
    const newBowlTeam = batTeam;
    const nextBatPlayers = getPlayingPlayersForTeam(match, newBatTeam);
    const nextBowlPlayers = getPlayingPlayersForTeam(match, newBowlTeam);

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
      matchStatusText: `${prev.superOverCount ? 'SUPER OVER • ' : ''}TARGET ${newTarget}`,
      innings: {
        battingTeamId: newBatTeam.id,
        bowlingTeamId: newBowlTeam.id,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extras: { wides: 0, noBalls: 0, byes: 0 },
        strikerId: nextBatPlayers[0]?.id || '',
        nonStrikerId: nextBatPlayers[1]?.id || nextBatPlayers[0]?.id || '',
        bowlerId:
          nextBowlPlayers.find((p) => p.role === 'BOWL')?.id ||
          nextBowlPlayers[nextBowlPlayers.length - 1]?.id ||
          nextBowlPlayers[0]?.id ||
          '',
        recentBalls: [],
        batterStats: {},
        bowlerStats: {},
        history: []
      }
    }));
    setOverlay((p) => ({ ...p, hudMode: 'auto', activeBanner: null }));
  };

  const startSuperOver = () => {
    const currentSnap: InningsSnapshot = {
      battingTeamId: match.innings.battingTeamId,
      bowlingTeamId: match.innings.bowlingTeamId,
      runs: match.innings.runs,
      wickets: match.innings.wickets,
      legalBalls: match.innings.legalBalls,
      batterStats: match.innings.batterStats,
      bowlerStats: match.innings.bowlerStats
    };
    const soBatTeam = batTeam;
    const soBowlTeam = bowlTeam;
    const soBatPlayers = getPlayingPlayersForTeam(match, soBatTeam);
    const soBowlPlayers = getPlayingPlayersForTeam(match, soBowlTeam);
    const nextSuperOverCount = (match.superOverCount || 0) + 1;

    onUpdateMatch((prev) => ({
      ...prev,
      phase: 'live',
      superOverCount: nextSuperOverCount,
      mainMatchMaxOvers: prev.mainMatchMaxOvers ?? prev.maxOvers,
      mainMatchInnings1: prev.mainMatchInnings1 || prev.firstInnings,
      mainMatchInnings2: prev.mainMatchInnings2 || currentSnap,
      maxOvers: 1,
      maxWickets: 2,
      inningsNumber: 1,
      targetRuns: 0,
      firstInningsSummary: '',
      firstInnings: undefined,
      resultWinnerId: undefined,
      resultMessage: undefined,
      matchStatusText:
        nextSuperOverCount > 1
          ? `SUPER OVER ${nextSuperOverCount} • 1ST INNINGS`
          : 'SUPER OVER • 1ST INNINGS',
      innings: {
        battingTeamId: soBatTeam.id,
        bowlingTeamId: soBowlTeam.id,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extras: { wides: 0, noBalls: 0, byes: 0 },
        strikerId: soBatPlayers[0]?.id || '',
        nonStrikerId: soBatPlayers[1]?.id || soBatPlayers[0]?.id || '',
        bowlerId:
          soBowlPlayers.find((p) => p.role === 'BOWL')?.id ||
          soBowlPlayers[soBowlPlayers.length - 1]?.id ||
          soBowlPlayers[0]?.id ||
          '',
        recentBalls: [],
        batterStats: {},
        bowlerStats: {},
        history: []
      }
    }));
    setOverlay((p) => ({ ...p, hudMode: 'auto', activeBanner: null }));
  };

  const tossWinnerTeam =
    match.tossWinnerId === teamA.id
      ? teamA
      : match.tossWinnerId === teamB.id
      ? teamB
      : null;

  const handleUpdatePreMatchToss = (nextWinnerId: string, nextDecision: 'bat' | 'bowl') => {
    onUpdateMatch((p) => {
      const nextBatting =
        !nextWinnerId ||
        (nextWinnerId === teamA.id && nextDecision === 'bat') ||
        (nextWinnerId === teamB.id && nextDecision === 'bowl')
          ? teamA
          : teamB;
      const nextBowling = nextBatting.id === teamA.id ? teamB : teamA;
      const nextBatters = getPlayingPlayersForTeam(p, nextBatting);
      const nextBowlers = getPlayingPlayersForTeam(p, nextBowling);
      const sameBatting = p.innings.battingTeamId === nextBatting.id;
      return {
        ...p,
        tossWinnerId: nextWinnerId,
        tossDecision: nextDecision,
        innings: {
          ...p.innings,
          battingTeamId: nextBatting.id,
          bowlingTeamId: nextBowling.id,
          strikerId: sameBatting ? p.innings.strikerId : nextBatters[0]?.id || '',
          nonStrikerId: sameBatting
            ? p.innings.nonStrikerId
            : nextBatters[1]?.id || nextBatters[0]?.id || '',
          bowlerId: sameBatting
            ? p.innings.bowlerId
            : nextBowlers.find((pl) => pl.role === 'BOWL')?.id ||
              nextBowlers[nextBowlers.length - 1]?.id ||
              nextBowlers[0]?.id ||
              ''
        }
      };
    });
    setOverlay((p) => ({ ...p, hudMode: 'auto', previewMatchup: null }));
  };

  return (
    <div className="panel-stack">
      {/* 1st Innings Complete / Innings Break Card */}
      {firstInningsDone && (
        <div className="card card-accent" style={{ borderColor: '#f97316' }}>
          <div className="card-header">
            <span style={{ color: '#fb923c' }}>
              {match.superOverCount ? 'Super Over • ' : ''}1st Innings Complete — Break
            </span>
            <span className="status-pill status-warn">INNINGS BREAK</span>
          </div>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#ffffff', marginBottom: 8 }}>
            {bowlTeam.name} need {match.innings.runs + 1} runs
            {match.maxOvers > 0 ? ` in ${match.maxOvers * 6} balls` : ''} to win
          </div>
          <button
            className="btn btn-primary btn-sm"
            style={{ width: '100%' }}
            onClick={startSecondInnings}
          >
            <Play size={14} /> Start 2nd Innings (Chase)
          </button>
        </div>
      )}

      {/* Automatic Match Result / Tie Banner Card */}
      {match.resultMessage && (
        <div
          className="card card-accent"
          style={{ borderColor: match.resultWinnerId ? '#22c55e' : '#f59e0b' }}
        >
          <div className="card-header">
            <span style={{ color: match.resultWinnerId ? '#4ade80' : '#fbbf24' }}>
              {match.resultWinnerId ? 'Match Finished' : 'Match Tied'}
              {match.matchStage ? ` • ${match.matchStage}` : ''}
            </span>
            <span className={`status-pill ${match.resultWinnerId ? 'status-ok' : 'status-warn'}`}>
              {match.resultWinnerId ? 'COMPLETE' : 'TIED'}
            </span>
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#ffffff', marginBottom: 8 }}>
            {match.resultMessage}
          </div>
          {!match.resultWinnerId && (
            <button
              className="btn btn-primary btn-sm"
              style={{ width: '100%', marginBottom: 6 }}
              onClick={startSuperOver}
            >
              <Play size={14} /> Start Super Over (1 Over • 2 Wkts)
            </button>
          )}
          <button
            className={`btn ${match.resultWinnerId ? 'btn-primary' : 'btn-secondary'} btn-sm`}
            style={{ width: '100%' }}
            onClick={() => onFinishMatch(match.resultWinnerId, match.resultMessage!)}
          >
            <CheckCircle2 size={14} /> Save Match Result &amp; Show on Break HUD
          </button>
        </div>
      )}

      {/* Pre-Match Toss HUD Control */}
      {match.phase === 'pre-match' && (
        <div className="card card-accent">
          <div className="card-header">
            <span>{tossWinnerTeam ? 'Pre-Match / Toss Screen Active' : 'Pre-Match (Toss Awaited)'}</span>
            <span className="status-pill status-warn">{tossWinnerTeam ? 'TOSS HUD' : 'PRE-TOSS'}</span>
          </div>
          <p className="muted-note" style={{ marginBottom: 8 }}>
            <strong>{teamA.name} vs {teamB.name}</strong> •{' '}
            {tossWinnerTeam
              ? `${tossWinnerTeam.name} won the toss & chose to ${match.tossDecision} first.`
              : 'Toss details not entered yet — set toss below when ready.'}
          </p>
          <div className="row-2" style={{ marginBottom: 8 }}>
            <label className="field">
              <span>Toss Winner</span>
              <select
                value={match.tossWinnerId}
                onChange={(e) => handleUpdatePreMatchToss(e.target.value, match.tossDecision)}
              >
                <option value="">Toss Pending (Before Toss)</option>
                <option value={teamA.id}>{teamA.name}</option>
                <option value={teamB.id}>{teamB.name}</option>
              </select>
            </label>
            <label className="field">
              <span>Toss Decision</span>
              <select
                value={match.tossDecision}
                onChange={(e) =>
                  handleUpdatePreMatchToss(match.tossWinnerId, e.target.value as 'bat' | 'bowl')
                }
              >
                <option value="bat">Bat First</option>
                <option value="bowl">Bowl First</option>
              </select>
            </label>
          </div>
          <button
            className="btn btn-primary btn-sm"
            style={{ width: '100%' }}
            onClick={() => {
              onUpdateMatch((p) => ({ ...p, phase: 'live' }));
              setOverlay((p) => ({ ...p, hudMode: 'auto', previewMatchup: null }));
            }}
          >
            <Play size={14} /> Batters &amp; Bowler Ready — Show Main Scorecard
          </button>
        </div>
      )}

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
        {match.phase !== 'pre-match' && (
          <div className="row-between mt-sm">
            <button
              className="btn btn-ghost btn-xs"
              onClick={() => {
                onUpdateMatch((p) => ({ ...p, phase: 'pre-match' }));
                setOverlay((p) => ({ ...p, hudMode: 'auto' }));
              }}
            >
              Show Toss HUD
            </button>
            <button
              className="btn btn-ghost btn-xs"
              onClick={() =>
                setOverlay((p) => ({
                  ...p,
                  hudMode: p.hudMode === 'break' ? 'auto' : 'break',
                  previewMatchup: null
                }))
              }
            >
              {overlay.hudMode === 'break' ? 'Back to Scorecard HUD' : 'Show Break HUD'}
            </button>
          </div>
        )}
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
              {activeBatPlayers.map((p) => {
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
              {activeBatPlayers.map((p) => {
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
            {activeBowlPlayers.map((p) => {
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
            disabled={isInningsLocked}
            onClick={() =>
              recordBall({ label: '0', runsToTeam: 0, runsToBatter: 0, runsToBowler: 0, isLegalBall: true })
            }
          >
            Dot (0)
          </button>
          <button
            className="btn btn-secondary btn-sm"
            disabled={isInningsLocked}
            onClick={() =>
              recordBall({ label: '1', runsToTeam: 1, runsToBatter: 1, runsToBowler: 1, isLegalBall: true })
            }
          >
            1 Run
          </button>
          <button
            className="btn btn-secondary btn-sm"
            disabled={isInningsLocked}
            onClick={() =>
              recordBall({ label: '2', runsToTeam: 2, runsToBatter: 2, runsToBowler: 2, isLegalBall: true })
            }
          >
            2 Runs
          </button>
          <button
            className="btn btn-secondary btn-sm"
            disabled={isInningsLocked}
            onClick={() =>
              recordBall({ label: '3', runsToTeam: 3, runsToBatter: 3, runsToBowler: 3, isLegalBall: true })
            }
          >
            3 Runs
          </button>
          <button
            className="btn btn-primary btn-sm"
            disabled={isInningsLocked}
            onClick={() =>
              recordBall({ label: '4', runsToTeam: 4, runsToBatter: 4, runsToBowler: 4, isLegalBall: true })
            }
          >
            FOUR (4)
          </button>
          <button
            className="btn btn-primary btn-sm"
            disabled={isInningsLocked}
            onClick={() =>
              recordBall({ label: '6', runsToTeam: 6, runsToBatter: 6, runsToBowler: 6, isLegalBall: true })
            }
          >
            SIX (6)
          </button>
          <button
            className="btn btn-warning btn-sm"
            disabled={isInningsLocked}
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
            Only Wide (+1)
          </button>
          <button
            className="btn btn-warning btn-sm"
            disabled={isInningsLocked}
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
            Only No Ball (+1)
          </button>
          <button
            className="btn btn-danger btn-sm"
            disabled={isInningsLocked}
            onClick={() => setShowWicketModal(true)}
          >
            WICKET!
          </button>
        </div>

        {/* 1. Wide + 1/2/3/4 (No batter run) */}
        <div className="mt-sm">
          <div className="muted-note" style={{ marginBottom: 4 }}>
            Wide + Runs (No Batter Run)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {[1, 2, 3, 4].map((r) => (
              <button
                key={`wd-${r}`}
                className="btn btn-warning btn-xs"
                disabled={isInningsLocked}
                onClick={() =>
                  recordBall({
                    label: `WD+${r}`,
                    runsToTeam: 1 + r,
                    runsToBatter: 0,
                    runsToBowler: 1 + r,
                    isLegalBall: false,
                    extraType: 'wide'
                  })
                }
              >
                WD+{r} ({1 + r})
              </button>
            ))}
          </div>
        </div>

        {/* 2. No Ball + 1/2/3/4 (Batter Run OR Extra Run) */}
        <div className="mt-sm">
          <div className="row-between" style={{ marginBottom: 4 }}>
            <span className="muted-note">No Ball + Runs</span>
            <div className="mini-btns">
              <button
                type="button"
                className={`chip chip-sm ${noBallRunTarget === 'batter' ? 'chip-active' : ''}`}
                onClick={() => setNoBallRunTarget('batter')}
              >
                Batter Run
              </button>
              <button
                type="button"
                className={`chip chip-sm ${noBallRunTarget === 'extra' ? 'chip-active' : ''}`}
                onClick={() => setNoBallRunTarget('extra')}
              >
                Extra Run
              </button>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {[1, 2, 3, 4].map((r) => (
              <button
                key={`nb-${noBallRunTarget}-${r}`}
                className="btn btn-warning btn-xs"
                disabled={isInningsLocked}
                onClick={() =>
                  recordBall(
                    noBallRunTarget === 'batter'
                      ? {
                          label: `NB+${r}`,
                          runsToTeam: 1 + r,
                          runsToBatter: r,
                          runsToBowler: 1 + r,
                          isLegalBall: false,
                          extraType: 'noball'
                        }
                      : {
                          label: `NB+E${r}`,
                          runsToTeam: 1 + r,
                          runsToBatter: 0,
                          runsToBowler: 1,
                          isLegalBall: false,
                          extraType: 'noball'
                        }
                  )
                }
              >
                NB+{r} ({noBallRunTarget === 'batter' ? 'Bat' : 'Ext'})
              </button>
            ))}
          </div>
        </div>

        {/* 4. Bye / Leg Bye + 1/2/3/4 (No batter run) */}
        <div className="mt-sm">
          <div className="muted-note" style={{ marginBottom: 4 }}>
            Bye / Leg Bye (No Batter Run)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {[1, 2, 3, 4].map((r) => (
              <button
                key={`bye-${r}`}
                className="btn btn-secondary btn-xs"
                disabled={isInningsLocked}
                onClick={() =>
                  recordBall({
                    label: `B${r}`,
                    runsToTeam: r,
                    runsToBatter: 0,
                    runsToBowler: 0,
                    isLegalBall: true,
                    extraType: 'bye'
                  })
                }
              >
                B/LB +{r}
              </button>
            ))}
          </div>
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
              min={0}
              max={90}
              value={match.maxOvers}
              onChange={(e) =>
                onUpdateMatch((p) => ({ ...p, maxOvers: Math.max(0, Number(e.target.value) || 0) }))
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
        <label className="field mt-sm">
          <span>Match Winner (Auto or Select)</span>
          <select
            value={manualWinnerId}
            onChange={(e) => setManualWinnerId(e.target.value)}
          >
            <option value="AUTO">Auto (From Score)</option>
            <option value={teamA.id}>{teamA.name} ({teamA.shortName})</option>
            <option value={teamB.id}>{teamB.name} ({teamB.shortName})</option>
            <option value="TIE">Match Tied / No Result</option>
          </select>
        </label>
        <button
          className="btn btn-primary btn-sm mt-sm"
          style={{ width: '100%' }}
          onClick={() => {
            let winnerId: string | undefined;
            let resultText = `${batTeam.shortName} ${match.innings.runs}/${match.innings.wickets}`;

            if (manualWinnerId === 'TIE') {
              winnerId = undefined;
              resultText = 'Match Tied / No Result';
            } else if (manualWinnerId !== 'AUTO') {
              winnerId = manualWinnerId;
              const winTeam = winnerId === teamA.id ? teamA : teamB;
              resultText = `${winTeam.name} won`;
            } else if (match.inningsNumber === 2 && match.targetRuns > 0) {
              const firstRuns = match.targetRuns - 1;
              if (match.innings.runs >= match.targetRuns) {
                winnerId = batTeam.id;
                const wktsLeft = Math.max(1, (match.maxWickets || 10) + 1 - match.innings.wickets);
                resultText = match.superOverCount
                  ? `${batTeam.name} won Super Over by ${wktsLeft} ${wktsLeft === 1 ? 'wicket' : 'wickets'}`
                  : `${batTeam.name} won by ${wktsLeft} ${wktsLeft === 1 ? 'wicket' : 'wickets'}`;
              } else if (match.innings.runs < firstRuns) {
                winnerId = bowlTeam.id;
                const margin = firstRuns - match.innings.runs;
                resultText = match.superOverCount
                  ? `${bowlTeam.name} won Super Over by ${margin} ${margin === 1 ? 'run' : 'runs'}`
                  : `${bowlTeam.name} won by ${margin} ${margin === 1 ? 'run' : 'runs'}`;
              } else {
                resultText = match.superOverCount ? 'Super Over Tied' : 'Match Tied';
              }
            }
            setManualWinnerId('AUTO');
            onFinishMatch(winnerId, resultText);
          }}
        >
          <CheckCircle2 size={14} /> Finish &amp; Save Match to My Tournaments
        </button>
        {match.inningsNumber === 2 && match.targetRuns > 0 && match.innings.runs === match.targetRuns - 1 && (
          <button
            className="btn btn-secondary btn-sm mt-sm"
            style={{ width: '100%' }}
            onClick={startSuperOver}
          >
            <Play size={14} /> Start Super Over (1 Over • 2 Wkts)
          </button>
        )}
      </div>

      <WicketTypeModal
        isOpen={showWicketModal}
        onClose={() => setShowWicketModal(false)}
        strikerId={match.innings.strikerId}
        nonStrikerId={match.innings.nonStrikerId}
        activeBatPlayers={activeBatPlayers}
        activeBowlPlayers={activeBowlPlayers}
        bowlerName={
          bowlTeam.players.find((p) => p.id === match.innings.bowlerId)?.name || 'Bowler'
        }
        onConfirm={(payload: WicketConfirmPayload) => {
          const bowlerName =
            bowlTeam.players.find((p) => p.id === match.innings.bowlerId)?.name || 'Bowler';
          const info = formatWicketDismissal({
            wicketType: payload.wicketType,
            bowlerName,
            fielderName: payload.fielderName
          });
          recordBall({
            label: 'W',
            runsToTeam: payload.completedRuns,
            runsToBatter: payload.completedRuns,
            runsToBowler: info.bowlerGetsWicket ? payload.completedRuns : 0,
            isLegalBall: true,
            isWicket: true,
            outPlayerId: payload.outPlayerId,
            wicketType: payload.wicketType,
            wicketTypeLabel: info.typeLabel,
            dismissalText: info.dismissalText,
            creditedBowlerWicket: info.bowlerGetsWicket
          });
          setShowWicketModal(false);
        }}
      />
    </div>
  );
};
