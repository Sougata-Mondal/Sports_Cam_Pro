import {
  BatterHandedness,
  LbwReviewOverlay,
  LbwTrackingPoint,
  LbwZone,
  WicketsVerdict
} from '../types/cricket';

// Official ICC Stump & Cricket Ball dimensions (cm)
export const STUMP_HALF_WIDTH_CM = 11.43; // Total width 22.86 cm (9 inches)
export const STUMP_HEIGHT_CM = 71.1; // 28 inches
export const BALL_RADIUS_CM = 3.6;

export interface LbwAnalysisInput {
  ballCode: string;
  batterName: string;
  bowlerName: string;
  handedness: BatterHandedness;
  isNoBall: boolean;
  batInvolved: boolean;
  shotOffered: boolean;
  onFieldCall: 'out' | 'not-out';
  // Screen-space horizontal/vertical offsets relative to middle stump (+ = screen right, - = screen left)
  pitchOffsetCm: number;
  pitchDistFromStumpsM: number;
  impactOffsetCm: number;
  impactDistFromStumpsM: number;
  impactHeightCm: number;
  seamSwingCm: number; // post-impact lateral turn/swing (+ = right on screen, - = left)
}

/**
 * Classifies a lateral offset (in cm relative to middle stump, where + is screen-right
 * as seen from the bowler's end) into outside-leg / in-line / outside-off for RHB or LHB.
 * From the bowler's camera view:
 * - For RHB: Leg side is screen-right (+), Off side is screen-left (-).
 * - For LHB: Off side is screen-right (+), Leg side is screen-left (-).
 */
export function classifyPitchLine(
  screenOffsetCm: number,
  handedness: BatterHandedness,
  includeBallRadius = true
): LbwZone {
  const halfZone = STUMP_HALF_WIDTH_CM + (includeBallRadius ? BALL_RADIUS_CM : 0);
  if (Math.abs(screenOffsetCm) <= halfZone) {
    return 'in-line';
  }
  const isLegSide = handedness === 'RHB' ? screenOffsetCm > 0 : screenOffsetCm < 0;
  return isLegSide ? 'outside-leg' : 'outside-off';
}

export function formatZoneLabel(zone: LbwZone): string {
  if (zone === 'in-line') return 'IN LINE';
  if (zone === 'outside-off') return 'OUTSIDE OFF';
  return 'OUTSIDE LEG';
}

/**
 * Projects 3D cricket ball trajectory from bounce -> pad impact -> stumps plane (z = 0)
 * and evaluates ICC Law 36 LBW decision rules completely.
 */
export function evaluateLbwDecision(
  input: LbwAnalysisInput,
  startedAt = Date.now()
): LbwReviewOverlay {
  const pitchDist = Math.max(0.8, input.pitchDistFromStumpsM);
  const impactDist = Math.max(0.2, Math.min(pitchDist - 0.15, input.impactDistFromStumpsM));
  const postBounceGap = Math.max(0.15, pitchDist - impactDist);

  // Project lateral line from bounce -> impact forward to stumps (z = 0) + subtle seam/spin curve
  const lateralSlope = (input.impactOffsetCm - input.pitchOffsetCm) / postBounceGap;
  const stumpArriveOffsetCm =
    input.impactOffsetCm + lateralSlope * impactDist + input.seamSwingCm * (impactDist / 2.2);

  // Project vertical bounce height to stumps plane: fuller bounce rises less, shorter bounce rises higher
  const naturalBounceRiseCmPerM = pitchDist > 4.2 ? 15 : pitchDist > 2.4 ? 10.5 : 6.5;
  const stumpArriveHeightCm = Math.max(
    4,
    input.impactHeightCm + naturalBounceRiseCmPerM * impactDist - impactDist * 2.5
  );

  // Law 36 Pitching & Impact lines (with ICC ball-radius/center thresholds)
  const pitchLine = classifyPitchLine(input.pitchOffsetCm, input.handedness, true);
  const impactLine = classifyPitchLine(input.impactOffsetCm, input.handedness, false);

  // Law 36 Wickets projection evaluation (Hitting vs Umpire's Call vs Missing)
  const absX = Math.abs(stumpArriveOffsetCm);
  const coreWidth = STUMP_HALF_WIDTH_CM;
  const outerEdgeWidth = STUMP_HALF_WIDTH_CM + BALL_RADIUS_CM;
  const coreTop = STUMP_HEIGHT_CM;
  const outerTop = STUMP_HEIGHT_CM + BALL_RADIUS_CM;

  let wicketsResult: WicketsVerdict = 'missing';
  let wicketsDetail = 'MISSING STUMPS';

  const stumpTargetName =
    absX <= 4
      ? 'MIDDLE STUMP'
      : input.handedness === 'RHB'
      ? stumpArriveOffsetCm < 0
        ? 'OFF STUMP'
        : 'LEG STUMP'
      : stumpArriveOffsetCm > 0
      ? 'OFF STUMP'
      : 'LEG STUMP';

  if (stumpArriveHeightCm > outerTop) {
    wicketsResult = 'missing';
    wicketsDetail = 'GOING OVER THE STUMPS';
  } else if (absX > outerEdgeWidth) {
    wicketsResult = 'missing';
    const sideLabel =
      input.handedness === 'RHB'
        ? stumpArriveOffsetCm < 0
          ? 'MISSING OFF STUMP'
          : 'MISSING LEG STUMP'
        : stumpArriveOffsetCm > 0
        ? 'MISSING OFF STUMP'
        : 'MISSING LEG STUMP';
    wicketsDetail = sideLabel;
  } else if (absX <= coreWidth && stumpArriveHeightCm <= coreTop) {
    wicketsResult = 'hitting';
    wicketsDetail = `HITTING ${stumpTargetName}`;
  } else {
    wicketsResult = 'umpires-call';
    wicketsDetail =
      stumpArriveHeightCm > coreTop
        ? "CLIPPING BAILS (UMPIRE'S CALL)"
        : `CLIPPING ${stumpTargetName} (UMPIRE'S CALL)`;
  }

  // Official ICC Law 36 Decision Logic
  let finalDecision: 'OUT' | 'NOT OUT' = 'NOT OUT';
  let reasonText = '';

  if (input.isNoBall) {
    finalDecision = 'NOT OUT';
    reasonText = 'No Ball — Batter cannot be out LBW (Law 36.1)';
  } else if (input.batInvolved) {
    finalDecision = 'NOT OUT';
    reasonText = 'Bat / Glove Involved — Ball struck bat before pad';
  } else if (pitchLine === 'outside-leg') {
    finalDecision = 'NOT OUT';
    reasonText = 'Pitching Outside Leg — Law 36.1.3 protects batter';
  } else if (impactLine === 'outside-leg') {
    finalDecision = 'NOT OUT';
    reasonText = 'Impact Outside Leg Stump — Cannot be out LBW';
  } else if (impactLine === 'outside-off' && input.shotOffered) {
    finalDecision = 'NOT OUT';
    reasonText = 'Impact Outside Off — Genuine shot offered (Law 36.1.4)';
  } else if (wicketsResult === 'missing') {
    finalDecision = 'NOT OUT';
    reasonText = `${wicketsDetail} — Ball projected to miss wickets`;
  } else if (wicketsResult === 'umpires-call') {
    finalDecision = input.onFieldCall === 'out' ? 'OUT' : 'NOT OUT';
    reasonText = `Umpire's Call on Wickets — On-field ${finalDecision} stands`;
  } else {
    finalDecision = 'OUT';
    reasonText =
      impactLine === 'outside-off' && !input.shotOffered
        ? `No Shot Offered • ${wicketsDetail} — OUT`
        : `All Criteria Met • ${wicketsDetail} — OUT`;
  }

  return {
    ballCode: input.ballCode,
    batterName: input.batterName,
    bowlerName: input.bowlerName,
    handedness: input.handedness,
    isNoBall: input.isNoBall,
    batInvolved: input.batInvolved,
    shotOffered: input.shotOffered,
    onFieldCall: input.onFieldCall,
    pitchLine,
    impactLine,
    wicketsResult,
    wicketsDetail,
    finalDecision,
    reasonText,
    pitchOffsetCm: Number(input.pitchOffsetCm.toFixed(1)),
    pitchDistFromStumpsM: Number(pitchDist.toFixed(2)),
    impactOffsetCm: Number(input.impactOffsetCm.toFixed(1)),
    impactDistFromStumpsM: Number(impactDist.toFixed(2)),
    impactHeightCm: Number(input.impactHeightCm.toFixed(1)),
    stumpArriveOffsetCm: Number(stumpArriveOffsetCm.toFixed(1)),
    stumpArriveHeightCm: Number(stumpArriveHeightCm.toFixed(1)),
    startedAt
  };
}

/**
 * Converts user-calibrated video frame points (Stumps base, Pitch bounce, Pad impact)
 * into real-world cm/meter trajectory parameters using the visible stump height/width scale.
 */
export function mapVideoPointsToPhysics(
  stumpBase: LbwTrackingPoint,
  pitchPoint: LbwTrackingPoint,
  impactPoint: LbwTrackingPoint
): {
  pitchOffsetCm: number;
  pitchDistFromStumpsM: number;
  impactOffsetCm: number;
  impactDistFromStumpsM: number;
  impactHeightCm: number;
} {
  // Approximate stump visual width in normalized 16:9 frame (~0.042 of frame width -> 22.86 cm)
  const cmPerNormX = 22.86 / 0.042;
  const pitchOffsetCm = (pitchPoint.x - stumpBase.x) * cmPerNormX;
  const impactOffsetCm = (impactPoint.x - stumpBase.x) * cmPerNormX;

  // Vertical separation relative to stumps indicates pitch distance & pad height
  const impactDy = Math.max(-0.22, stumpBase.y - impactPoint.y);
  const impactHeightCm = Math.max(10, Math.min(90, 38 + impactDy * 210));
  const pitchDistFromStumpsM = Math.max(
    1.2,
    Math.min(7.5, 2.2 + Math.abs(pitchPoint.y - impactPoint.y) * 26)
  );
  const impactDistFromStumpsM = Math.max(
    0.4,
    Math.min(pitchDistFromStumpsM - 0.3, 0.8 + Math.abs(impactPoint.y - stumpBase.y) * 9)
  );

  return {
    pitchOffsetCm: Math.max(-42, Math.min(42, pitchOffsetCm)),
    pitchDistFromStumpsM,
    impactOffsetCm: Math.max(-42, Math.min(42, impactOffsetCm)),
    impactDistFromStumpsM,
    impactHeightCm
  };
}

/**
 * Runs lightweight client-side frame-differencing motion analysis across a virtual ball clip
 * to detect moving ball clusters and suggest Pitch Bounce, Impact, and Stumps points.
 */
export async function autoTrackBallFromFrames(
  frames: string[],
  defaultStump: LbwTrackingPoint = { x: 0.5, y: 0.52 }
): Promise<{
  pitchPoint: LbwTrackingPoint;
  impactPoint: LbwTrackingPoint;
  pitchFrameIdx: number;
  impactFrameIdx: number;
  detectedCount: number;
}> {
  if (frames.length < 4 || typeof document === 'undefined') {
    return {
      pitchPoint: { x: defaultStump.x - 0.012, y: Math.min(0.85, defaultStump.y + 0.1) },
      impactPoint: { x: defaultStump.x - 0.005, y: Math.max(0.2, defaultStump.y - 0.02) },
      pitchFrameIdx: Math.floor(frames.length * 0.45),
      impactFrameIdx: Math.floor(frames.length * 0.78),
      detectedCount: 0
    };
  }

  const w = 160;
  const h = 90;
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const ctx = off.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      pitchPoint: { x: defaultStump.x - 0.012, y: Math.min(0.85, defaultStump.y + 0.1) },
      impactPoint: { x: defaultStump.x - 0.005, y: Math.max(0.2, defaultStump.y - 0.02) },
      pitchFrameIdx: Math.floor(frames.length * 0.45),
      impactFrameIdx: Math.floor(frames.length * 0.78),
      detectedCount: 0
    };
  }

  const loadImg = (src: string) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  // Sample up to 18 frames evenly for fast responsiveness on mobile
  const step = Math.max(1, Math.floor(frames.length / 18));
  const sampled: { idx: number; data: Uint8ClampedArray }[] = [];
  for (let i = 0; i < frames.length; i += step) {
    const img = await loadImg(frames[i]);
    if (!img) continue;
    ctx.drawImage(img, 0, 0, w, h);
    sampled.push({ idx: i, data: ctx.getImageData(0, 0, w, h).data });
  }

  const detections: { frameIdx: number; x: number; y: number; weight: number }[] = [];
  // Scan center pitch corridor (x: 20%..80%, y: 18%..88%) for bright moving ball deltas
  const xMin = Math.floor(w * 0.2);
  const xMax = Math.floor(w * 0.8);
  const yMin = Math.floor(h * 0.18);
  const yMax = Math.floor(h * 0.88);

  for (let s = 1; s < sampled.length; s++) {
    const prev = sampled[s - 1].data;
    const curr = sampled[s].data;
    let sumX = 0;
    let sumY = 0;
    let sumW = 0;

    for (let y = yMin; y < yMax; y++) {
      for (let x = xMin; x < xMax; x++) {
        const p = (y * w + x) * 4;
        const dr = Math.abs(curr[p] - prev[p]);
        const dg = Math.abs(curr[p + 1] - prev[p + 1]);
        const db = Math.abs(curr[p + 2] - prev[p + 2]);
        const diff = dr + dg + db;
        // Weight smaller localized high-contrast ball motion clusters near stump center
        if (diff > 95) {
          const distPenalty = 1 + Math.abs(x / w - defaultStump.x) * 3;
          const weight = diff / distPenalty;
          sumX += (x / w) * weight;
          sumY += (y / h) * weight;
          sumW += weight;
        }
      }
    }

    if (sumW > 180) {
      detections.push({
        frameIdx: sampled[s].idx,
        x: sumX / sumW,
        y: sumY / sumW,
        weight: sumW
      });
    }
  }

  if (detections.length >= 2) {
    // Bounce = lowest vertical point (largest y) in earlier 70% of detections
    const bounceSearchLimit = Math.max(1, Math.floor(detections.length * 0.75));
    let pitchDet = detections[0];
    for (let i = 1; i < bounceSearchLimit; i++) {
      if (detections[i].y > pitchDet.y) pitchDet = detections[i];
    }
    const impactDet = detections[detections.length - 1];
    return {
      pitchPoint: { x: pitchDet.x, y: pitchDet.y },
      impactPoint: { x: impactDet.x, y: impactDet.y },
      pitchFrameIdx: pitchDet.frameIdx,
      impactFrameIdx: impactDet.frameIdx,
      detectedCount: detections.length
    };
  }

  return {
    pitchPoint: { x: defaultStump.x - 0.012, y: Math.min(0.85, defaultStump.y + 0.1) },
    impactPoint: { x: defaultStump.x - 0.005, y: Math.max(0.2, defaultStump.y - 0.02) },
    pitchFrameIdx: Math.floor(frames.length * 0.45),
    impactFrameIdx: Math.floor(frames.length * 0.78),
    detectedCount: 0
  };
}
