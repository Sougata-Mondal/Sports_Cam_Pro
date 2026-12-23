import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  MonitorPlay,
  Pause,
  Play,
  RotateCcw,
  ScanSearch,
  SkipBack,
  SkipForward,
  Target,
  Trash2,
  X
} from 'lucide-react';
import {
  BatterHandedness,
  LbwReviewOverlay,
  LbwTrackingPoint,
  VirtualBallClip
} from '../types/cricket';
import { drawLbwHawkEyeCard } from '../utils/canvasScoreboard';
import {
  autoTrackBallFromFrames,
  evaluateLbwDecision,
  mapVideoPointsToPhysics
} from '../utils/lbwEngine';

interface LbwDetectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  ballClips: VirtualBallClip[];
  activeLbw: LbwReviewOverlay | null | undefined;
  defaultBatterName: string;
  defaultBowlerName: string;
  onShowOnScreen: (lbw: LbwReviewOverlay) => void;
  onClearFromScreen: () => void;
}

type CalibrationStep = 'stumps' | 'pitch' | 'impact';

export const LbwDetectionModal: React.FC<LbwDetectionModalProps> = ({
  isOpen,
  onClose,
  ballClips,
  activeLbw,
  defaultBatterName,
  defaultBowlerName,
  onShowOnScreen,
  onClearFromScreen
}) => {
  const [selectedClipId, setSelectedClipId] = useState<string>('');
  const [ballSearchInput, setBallSearchInput] = useState<string>('');
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<0.25 | 0.5 | 1>(0.5);

  const [calMode, setCalMode] = useState<CalibrationStep>('pitch');
  const [stumpPoint, setStumpPoint] = useState<LbwTrackingPoint>({ x: 0.5, y: 0.52 });
  const [pitchPoint, setPitchPoint] = useState<LbwTrackingPoint>({ x: 0.492, y: 0.61 });
  const [impactPoint, setImpactPoint] = useState<LbwTrackingPoint>({ x: 0.496, y: 0.5 });

  const [handedness, setHandedness] = useState<BatterHandedness>('RHB');
  const [isNoBall, setIsNoBall] = useState(false);
  const [batInvolved, setBatInvolved] = useState(false);
  const [shotOffered, setShotOffered] = useState(true);
  const [onFieldCall, setOnFieldCall] = useState<'out' | 'not-out'>('not-out');
  const [seamSwingCm, setSeamSwingCm] = useState(0);
  const [pitchDistOverrideM, setPitchDistOverrideM] = useState<number | null>(null);
  const [impactHeightOverrideCm, setImpactHeightOverrideCm] = useState<number | null>(null);
  const [trackingInfo, setTrackingInfo] = useState<string | null>(null);
  const [animSeed, setAnimSeed] = useState<number>(() => Date.now());

  const hawkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const clipImgWrapRef = useRef<HTMLDivElement | null>(null);

  // Sync default selected clip whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    if (ballClips.length > 0) {
      const first = ballClips[0];
      setSelectedClipId(first.id);
      setBallSearchInput(first.ballCode);
      setIsNoBall(first.isNoBall);
      setFrameIdx(0);
      setPlaying(true);
      setAnimSeed(Date.now());
    }
  }, [isOpen, ballClips.length]);

  const selectedClip = useMemo(() => {
    if (ballClips.length === 0) return null;
    if (selectedClipId) {
      const byId = ballClips.find((c) => c.id === selectedClipId);
      if (byId) return byId;
    }
    return ballClips[0];
  }, [ballClips, selectedClipId]);

  const handleSelectBallByInput = (code: string) => {
    setBallSearchInput(code);
    const norm = code.trim().toLowerCase();
    if (!norm) return;
    const matched = ballClips.find(
      (c) => c.ballCode.toLowerCase() === norm || `${c.ballCode}`.includes(norm)
    );
    if (matched) {
      setSelectedClipId(matched.id);
      setIsNoBall(matched.isNoBall);
      setFrameIdx(0);
      setPitchDistOverrideM(null);
      setImpactHeightOverrideCm(null);
      setAnimSeed(Date.now());
    }
  };

  // Playback loop for the selected virtual ball clip frames
  useEffect(() => {
    if (!isOpen || !playing || !selectedClip || selectedClip.frames.length <= 1) return;
    const fps = (selectedClip.frameRate || 12) * speed;
    const intervalMs = Math.max(40, Math.round(1000 / fps));
    const id = window.setInterval(() => {
      setFrameIdx((prev) => (prev + 1) % selectedClip.frames.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isOpen, playing, selectedClip, speed]);

  const runAutoTrack = async () => {
    if (!selectedClip || selectedClip.frames.length < 4) {
      setTrackingInfo('Not enough frames in this clip — tap Pitch & Impact points manually.');
      return;
    }
    setTrackingInfo('Scanning ball motion across clip frames...');
    const res = await autoTrackBallFromFrames(selectedClip.frames, stumpPoint);
    setPitchPoint(res.pitchPoint);
    setImpactPoint(res.impactPoint);
    setPitchDistOverrideM(null);
    setImpactHeightOverrideCm(null);
    setAnimSeed(Date.now());
    if (res.detectedCount >= 2) {
      setFrameIdx(res.impactFrameIdx);
      setPlaying(false);
      setTrackingInfo(
        `Detected moving ball in ${res.detectedCount} frames — verify Stumps/Bounce/Impact markers below.`
      );
    } else {
      setTrackingInfo(
        'Low ball contrast in video — tap Stumps, Pitch Bounce, and Impact directly on the frame for pinpoint accuracy.'
      );
    }
  };

  const physics = useMemo(() => {
    const mapped = mapVideoPointsToPhysics(stumpPoint, pitchPoint, impactPoint);
    return {
      ...mapped,
      pitchDistFromStumpsM: pitchDistOverrideM ?? mapped.pitchDistFromStumpsM,
      impactHeightCm: impactHeightOverrideCm ?? mapped.impactHeightCm
    };
  }, [stumpPoint, pitchPoint, impactPoint, pitchDistOverrideM, impactHeightOverrideCm]);

  const lbwResult = useMemo<LbwReviewOverlay>(
    () =>
      evaluateLbwDecision(
        {
          ballCode: selectedClip?.ballCode || ballSearchInput.trim() || 'LIVE',
          batterName: selectedClip?.batterName || defaultBatterName || 'Batter',
          bowlerName: selectedClip?.bowlerName || defaultBowlerName || 'Bowler',
          handedness,
          isNoBall,
          batInvolved,
          shotOffered,
          onFieldCall,
          pitchOffsetCm: physics.pitchOffsetCm,
          pitchDistFromStumpsM: physics.pitchDistFromStumpsM,
          impactOffsetCm: physics.impactOffsetCm,
          impactDistFromStumpsM: physics.impactDistFromStumpsM,
          impactHeightCm: physics.impactHeightCm,
          seamSwingCm
        },
        animSeed
      ),
    [
      selectedClip,
      ballSearchInput,
      defaultBatterName,
      defaultBowlerName,
      handedness,
      isNoBall,
      batInvolved,
      shotOffered,
      onFieldCall,
      physics,
      seamSwingCm,
      animSeed
    ]
  );

  // Render live animated Hawk-Eye preview inside the modal
  useEffect(() => {
    if (!isOpen) return;
    let rafId = 0;
    const render = () => {
      const c = hawkCanvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, c.width, c.height);
          drawLbwHawkEyeCard(ctx, 0, 0, c.width, c.height, lbwResult, Date.now());
        }
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, lbwResult]);

  if (!isOpen) return null;

  const handleFrameClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!clipImgWrapRef.current) return;
    const rect = clipImgWrapRef.current.getBoundingClientRect();
    const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));
    const pt = { x: nx, y: ny };

    if (calMode === 'stumps') {
      setStumpPoint(pt);
      setCalMode('pitch');
    } else if (calMode === 'pitch') {
      setPitchPoint(pt);
      setPitchDistOverrideM(null);
      setCalMode('impact');
    } else {
      setImpactPoint(pt);
      setImpactHeightOverrideCm(null);
    }
    setAnimSeed(Date.now());
  };

  const currentFrameSrc =
    selectedClip && selectedClip.frames.length > 0
      ? selectedClip.frames[Math.min(frameIdx, selectedClip.frames.length - 1)]
      : null;

  return (
    <div className="lbw-modal-backdrop" role="dialog" aria-modal="true" aria-label="LBW Detection DRS">
      <div className="lbw-modal">
        <header className="lbw-modal-header">
          <div className="lbw-modal-title">
            <Target size={18} style={{ color: '#f97316' }} />
            <div>
              <h2>LBW Detection • DRS Ball Tracking</h2>
              <p>Select any saved ball clip, mark Pitch &amp; Impact, and project onto screen</p>
            </div>
          </div>
          <div className="lbw-header-actions">
            {activeLbw && (
              <button
                type="button"
                className="btn btn-danger btn-xs"
                onClick={onClearFromScreen}
              >
                <Trash2 size={13} /> Hide From Screen
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="lbw-modal-body">
          {/* Left Column: Virtual Ball Clip Selector & Video Frame Calibration */}
          <div className="lbw-col">
            <div className="card">
              <div className="card-header">
                <span>1. Select Virtual Ball Clip ({ballClips.length} Saved)</span>
              </div>
              <div className="row-2">
                <label className="field">
                  <span>Enter Ball No. (e.g. 0.4)</span>
                  <input
                    type="text"
                    value={ballSearchInput}
                    onChange={(e) => handleSelectBallByInput(e.target.value)}
                    placeholder="e.g. 0.4 or 1.2"
                  />
                </label>
                <label className="field">
                  <span>Saved Delivery Clips</span>
                  <select
                    value={selectedClip?.id || ''}
                    onChange={(e) => {
                      const clip = ballClips.find((c) => c.id === e.target.value);
                      if (!clip) return;
                      setSelectedClipId(clip.id);
                      setBallSearchInput(clip.ballCode);
                      setIsNoBall(clip.isNoBall);
                      setFrameIdx(0);
                      setPitchDistOverrideM(null);
                      setImpactHeightOverrideCm(null);
                      setAnimSeed(Date.now());
                    }}
                  >
                    {ballClips.length === 0 ? (
                      <option value="">No ball clips yet (score a ball first)</option>
                    ) : (
                      ballClips.map((c) => (
                        <option key={c.id} value={c.id}>
                          Inn {c.inningsNumber} • Ball {c.ballCode} ({c.label}) — {c.batterName}
                        </option>
                      ))
                    )}
                  </select>
                </label>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <span>2. Clip Slow-Mo &amp; Calibration</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  disabled={!selectedClip || selectedClip.frames.length < 4}
                  onClick={runAutoTrack}
                >
                  <ScanSearch size={12} /> Auto-Detect Ball
                </button>
              </div>

              <div className="chip-grid" style={{ marginBottom: 8 }}>
                <button
                  type="button"
                  className={`chip chip-sm ${calMode === 'stumps' ? 'chip-active' : ''}`}
                  onClick={() => setCalMode('stumps')}
                >
                  <Crosshair size={12} /> 1. Tap Stumps
                </button>
                <button
                  type="button"
                  className={`chip chip-sm ${calMode === 'pitch' ? 'chip-active' : ''}`}
                  onClick={() => setCalMode('pitch')}
                >
                  <Crosshair size={12} /> 2. Tap Pitch Bounce
                </button>
                <button
                  type="button"
                  className={`chip chip-sm ${calMode === 'impact' ? 'chip-active' : ''}`}
                  onClick={() => setCalMode('impact')}
                >
                  <Crosshair size={12} /> 3. Tap Pad Impact
                </button>
              </div>

              <div
                ref={clipImgWrapRef}
                className="lbw-clip-stage"
                onClick={handleFrameClick}
                title="Click on frame to mark active calibration point"
              >
                {currentFrameSrc ? (
                  <img src={currentFrameSrc} alt="Saved ball delivery frame" draggable={false} />
                ) : (
                  <div className="lbw-clip-empty">
                    Score any delivery first to automatically save its virtual ball clip, or adjust Pitch/Impact markers here directly.
                  </div>
                )}

                {/* Trajectory Overlay SVG over video frame */}
                <svg className="lbw-cal-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <line
                    x1={pitchPoint.x * 100}
                    y1={pitchPoint.y * 100}
                    x2={impactPoint.x * 100}
                    y2={impactPoint.y * 100}
                    stroke="#ef4444"
                    strokeWidth="0.9"
                  />
                  <line
                    x1={impactPoint.x * 100}
                    y1={impactPoint.y * 100}
                    x2={stumpPoint.x * 100}
                    y2={stumpPoint.y * 100}
                    stroke="#f97316"
                    strokeWidth="0.9"
                    strokeDasharray="2 1.5"
                  />
                  <circle cx={stumpPoint.x * 100} cy={stumpPoint.y * 100} r="2.2" fill="#fde047" />
                  <circle cx={pitchPoint.x * 100} cy={pitchPoint.y * 100} r="2.2" fill="#38bdf8" />
                  <circle cx={impactPoint.x * 100} cy={impactPoint.y * 100} r="2.2" fill="#ef4444" />
                </svg>

                <div className="lbw-cal-legend">
                  <span style={{ color: '#fde047' }}>● Stumps</span>
                  <span style={{ color: '#38bdf8' }}>● Bounce</span>
                  <span style={{ color: '#f87171' }}>● Impact</span>
                </div>
              </div>

              {selectedClip && selectedClip.frames.length > 0 && (
                <div className="lbw-player-bar mt-sm">
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => setPlaying((p) => !p)}
                  >
                    {playing ? <Pause size={12} /> : <Play size={12} />}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => {
                      setPlaying(false);
                      setFrameIdx(
                        (p) => (p - 1 + selectedClip.frames.length) % selectedClip.frames.length
                      );
                    }}
                  >
                    <SkipBack size={12} />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, selectedClip.frames.length - 1)}
                    value={frameIdx}
                    onChange={(e) => {
                      setPlaying(false);
                      setFrameIdx(Number(e.target.value));
                    }}
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => {
                      setPlaying(false);
                      setFrameIdx((p) => (p + 1) % selectedClip.frames.length);
                    }}
                  >
                    <SkipForward size={12} />
                  </button>
                  <select
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value) as 0.25 | 0.5 | 1)}
                    style={{ width: 68 }}
                  >
                    <option value={0.25}>0.25x</option>
                    <option value={0.5}>0.5x</option>
                    <option value={1}>1x</option>
                  </select>
                </div>
              )}

              {trackingInfo && (
                <p className="muted-note mt-sm" style={{ color: '#fdba74' }}>
                  {trackingInfo}
                </p>
              )}
            </div>
          </div>

          {/* Right Column: ICC Law 36 Inputs + Live Hawk-Eye Visual Output */}
          <div className="lbw-col">
            <div className="card">
              <div className="card-header">
                <span>3. ICC Law 36 Parameters</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => setAnimSeed(Date.now())}
                >
                  <RotateCcw size={12} /> Replay Graphic
                </button>
              </div>

              <div className="row-2">
                <label className="field">
                  <span>Batter Handedness</span>
                  <select
                    value={handedness}
                    onChange={(e) => {
                      setHandedness(e.target.value as BatterHandedness);
                      setAnimSeed(Date.now());
                    }}
                  >
                    <option value="RHB">Right-Hand (RHB)</option>
                    <option value="LHB">Left-Hand (LHB)</option>
                  </select>
                </label>
                <label className="field">
                  <span>On-Field Umpire Call</span>
                  <select
                    value={onFieldCall}
                    onChange={(e) => {
                      setOnFieldCall(e.target.value as 'out' | 'not-out');
                      setAnimSeed(Date.now());
                    }}
                  >
                    <option value="not-out">NOT OUT</option>
                    <option value="out">OUT</option>
                  </select>
                </label>
              </div>

              <div className="chip-grid mt-sm">
                <button
                  type="button"
                  className={`chip chip-sm ${!isNoBall ? 'chip-active' : ''}`}
                  onClick={() => {
                    setIsNoBall(false);
                    setAnimSeed(Date.now());
                  }}
                >
                  Fair Delivery
                </button>
                <button
                  type="button"
                  className={`chip chip-sm ${isNoBall ? 'chip-active' : ''}`}
                  onClick={() => {
                    setIsNoBall(true);
                    setAnimSeed(Date.now());
                  }}
                >
                  No Ball
                </button>
                <button
                  type="button"
                  className={`chip chip-sm ${!batInvolved ? 'chip-active' : ''}`}
                  onClick={() => {
                    setBatInvolved(false);
                    setAnimSeed(Date.now());
                  }}
                >
                  No Bat / Edge
                </button>
                <button
                  type="button"
                  className={`chip chip-sm ${batInvolved ? 'chip-active' : ''}`}
                  onClick={() => {
                    setBatInvolved(true);
                    setAnimSeed(Date.now());
                  }}
                >
                  Bat Edge Hit
                </button>
                <button
                  type="button"
                  className={`chip chip-sm ${shotOffered ? 'chip-active' : ''}`}
                  onClick={() => {
                    setShotOffered(true);
                    setAnimSeed(Date.now());
                  }}
                >
                  Shot Offered
                </button>
                <button
                  type="button"
                  className={`chip chip-sm ${!shotOffered ? 'chip-active' : ''}`}
                  onClick={() => {
                    setShotOffered(false);
                    setAnimSeed(Date.now());
                  }}
                >
                  No Shot Offered
                </button>
              </div>

              <div className="row-3 mt-sm">
                <label className="field">
                  <span>Turn / Swing ({seamSwingCm > 0 ? `+${seamSwingCm}` : seamSwingCm}cm)</span>
                  <input
                    type="range"
                    min={-18}
                    max={18}
                    step={1}
                    value={seamSwingCm}
                    onChange={(e) => {
                      setSeamSwingCm(Number(e.target.value));
                      setAnimSeed(Date.now());
                    }}
                  />
                </label>
                <label className="field">
                  <span>Impact Ht ({Math.round(physics.impactHeightCm)}cm)</span>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    step={1}
                    value={Math.round(physics.impactHeightCm)}
                    onChange={(e) => {
                      setImpactHeightOverrideCm(Number(e.target.value));
                      setAnimSeed(Date.now());
                    }}
                  />
                </label>
                <label className="field">
                  <span>Pitch Len ({physics.pitchDistFromStumpsM.toFixed(1)}m)</span>
                  <input
                    type="range"
                    min={1.0}
                    max={7.5}
                    step={0.1}
                    value={physics.pitchDistFromStumpsM}
                    onChange={(e) => {
                      setPitchDistOverrideM(Number(e.target.value));
                      setAnimSeed(Date.now());
                    }}
                  />
                </label>
              </div>
            </div>

            {/* Live TV Hawk-Eye Visual Preview */}
            <div className="card card-accent">
              <div className="card-header">
                <span>4. Visual LBW Ball Tracking Output</span>
                <span
                  className={`status-pill ${
                    lbwResult.finalDecision === 'OUT' ? 'status-live' : 'status-ok'
                  }`}
                >
                  {lbwResult.finalDecision}
                </span>
              </div>
              <canvas
                ref={hawkCanvasRef}
                width={860}
                height={376}
                className="lbw-preview-canvas"
              />
              <div className="row-2 mt-sm">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    onShowOnScreen({ ...lbwResult, startedAt: Date.now() });
                    onClose();
                  }}
                >
                  <MonitorPlay size={14} /> Show LBW Visual on Broadcast Screen
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={onClearFromScreen}
                >
                  Clear LBW from Screen
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
