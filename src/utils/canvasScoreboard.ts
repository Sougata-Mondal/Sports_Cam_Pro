import {
  CricketMatchState,
  CricketTeam,
  LbwReviewOverlay,
  OverlayConfig,
  ScoreboardTheme,
  ScoreboardVisualConfig
} from '../types/cricket';
import {
  getPlayingPlayersForTeam,
  isFirstInningsFinished
} from '../presets/cricketDefaults';
import {
  BALL_RADIUS_CM,
  formatZoneLabel,
  STUMP_HALF_WIDTH_CM,
  STUMP_HEIGHT_CM
} from './lbwEngine';

interface ThemePalette {
  bg: string;
  bgSecondary: string;
  text: string;
  mutedText: string;
  accent: string;
  border: string;
  scoreBg: string;
}

const THEME_PALETTES: Record<ScoreboardTheme, ThemePalette> = {
  'broadcast-dark': {
    bg: 'rgba(10, 15, 28, 0.94)',
    bgSecondary: 'rgba(22, 32, 54, 0.96)',
    text: '#f8fafc',
    mutedText: '#94a3b8',
    accent: '#38bdf8',
    border: 'rgba(255, 255, 255, 0.16)',
    scoreBg: 'rgba(255, 255, 255, 0.08)'
  },
  'neon-esports': {
    bg: 'rgba(12, 10, 29, 0.94)',
    bgSecondary: 'rgba(30, 22, 66, 0.96)',
    text: '#ffffff',
    mutedText: '#c4b5fd',
    accent: '#22d3ee',
    border: 'rgba(34, 211, 238, 0.45)',
    scoreBg: 'rgba(34, 211, 238, 0.15)'
  },
  'classic-light': {
    bg: 'rgba(248, 250, 252, 0.95)',
    bgSecondary: 'rgba(226, 232, 240, 0.96)',
    text: '#0f172a',
    mutedText: '#475569',
    accent: '#0284c7',
    border: 'rgba(15, 23, 42, 0.14)',
    scoreBg: 'rgba(15, 23, 42, 0.08)'
  },
  'gold-championship': {
    bg: 'rgba(20, 16, 12, 0.95)',
    bgSecondary: 'rgba(42, 32, 18, 0.96)',
    text: '#fefce8',
    mutedText: '#fde68a',
    accent: '#f59e0b',
    border: 'rgba(245, 158, 11, 0.5)',
    scoreBg: 'rgba(245, 158, 11, 0.16)'
  }
};

const imageCache = new Map<string, HTMLImageElement>();

function getCachedImage(dataUrl?: string): HTMLImageElement | null {
  if (!dataUrl) return null;
  let img = imageCache.get(dataUrl);
  if (!img) {
    img = new Image();
    img.src = dataUrl;
    imageCache.set(dataUrl, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatOvers(balls: number): string {
  const safe = Math.max(0, Math.floor(balls));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTeamBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  team: CricketTeam
) {
  const img = getCachedImage(team.logoDataUrl);
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, Math.max(4, size * 0.18));
  ctx.clip();
  if (img) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, size, size);
    ctx.drawImage(img, x, y, size, size);
  } else {
    ctx.fillStyle = team.primaryColor;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(size * 0.36)}px Oswald, Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(team.shortName.slice(0, 3).toUpperCase(), x + size / 2, y + size / 2 + 1);
  }
  ctx.restore();
}

function resolveOrigin(
  cfg: ScoreboardVisualConfig,
  canvasW: number,
  canvasH: number,
  boxW: number,
  boxH: number,
  hasTicker: boolean
): { x: number; y: number } {
  const padX = Math.round(canvasW * 0.025);
  const padTop = Math.round(canvasH * 0.03);
  const padBottom = Math.round(canvasH * (hasTicker ? 0.085 : 0.036));

  switch (cfg.position) {
    case 'top-left':
      return { x: padX, y: padTop };
    case 'top-center':
      return { x: (canvasW - boxW) / 2, y: padTop };
    case 'top-right':
      return { x: canvasW - boxW - padX, y: padTop };
    case 'bottom-left':
      return { x: padX, y: canvasH - boxH - padBottom };
    case 'bottom-center':
      return { x: (canvasW - boxW) / 2, y: canvasH - boxH - padBottom };
    case 'bottom-right':
      return { x: canvasW - boxW - padX, y: canvasH - boxH - padBottom };
    case 'custom': {
      const cx = Math.max(8, Math.min(canvasW - boxW - 8, cfg.customX * canvasW));
      const cy = Math.max(8, Math.min(canvasH - boxH - 8, cfg.customY * canvasH));
      return { x: cx, y: cy };
    }
  }
}

export interface ScoreboardBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

function formatBatterLine(match: CricketMatchState, team: CricketTeam, playerId: string, isStriker: boolean): string {
  const player = team.players.find((p) => p.id === playerId);
  if (!player) return isStriker ? 'Select Striker' : 'Select Non-Striker';
  const st = match.innings.batterStats[playerId];
  const r = st?.runs ?? 0;
  const b = st?.balls ?? 0;
  return `${isStriker ? '▶ ' : ''}${player.name}  ${r}${isStriker ? '*' : ''} (${b})`;
}

function formatBowlerLine(match: CricketMatchState, team: CricketTeam, playerId: string): string {
  const player = team.players.find((p) => p.id === playerId);
  if (!player) return 'Select Bowler';
  const st = match.innings.bowlerStats[playerId];
  const w = st?.wickets ?? 0;
  const r = st?.runs ?? 0;
  const b = st?.balls ?? 0;
  return `${player.name}  ${w}-${r} (${formatOvers(b)})`;
}

export function drawCricketDemoPitch(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  nowMs: number,
  batTeam: CricketTeam | null,
  bowlTeam: CricketTeam | null
) {
  // Stadium outfield
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.55, w * 0.08, w * 0.5, h * 0.55, w * 0.65);
  grad.addColorStop(0, '#1e7e34');
  grad.addColorStop(0.6, '#145a28');
  grad.addColorStop(1, '#0b2e16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Boundary rope oval
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = Math.max(2, w / 360);
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.54, w * 0.43, h * 0.36, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 30-yard circle
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.54, w * 0.23, h * 0.19, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // 22-yard center pitch strip
  const pitchW = w * 0.055;
  const pitchH = h * 0.24;
  const px = (w - pitchW) / 2;
  const py = h * 0.54 - pitchH / 2;
  ctx.fillStyle = '#d6b67c';
  ctx.fillRect(px, py, pitchW, pitchH);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px - 6, py + 16);
  ctx.lineTo(px + pitchW + 6, py + 16);
  ctx.moveTo(px - 6, py + pitchH - 16);
  ctx.lineTo(px + pitchW + 6, py + pitchH - 16);
  ctx.stroke();

  // Animated ball & players
  const t = nowMs / 1000;
  const fieldPositions = [
    [0.34, 0.42],
    [0.66, 0.43],
    [0.29, 0.62],
    [0.71, 0.61],
    [0.5, 0.27],
    [0.42, 0.74]
  ];
  fieldPositions.forEach(([fx, fy], i) => {
    ctx.beginPath();
    ctx.arc(
      w * (fx + Math.sin(t + i) * 0.01),
      h * (fy + Math.cos(t + i) * 0.01),
      w * 0.009,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = bowlTeam?.primaryColor || '#ea580c';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  // Two batters at creases
  [py + 16, py + pitchH - 16].forEach((by, idx) => {
    ctx.beginPath();
    ctx.arc(w * 0.5 + (idx === 0 ? -8 : 8), by, w * 0.01, 0, Math.PI * 2);
    ctx.fillStyle = batTeam?.primaryColor || '#0284c7';
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // Cricket ball moving
  const ballProgress = (t * 0.7) % 1;
  const ballY = py + 16 + ballProgress * (pitchH - 32);
  ctx.beginPath();
  ctx.arc(w * 0.5, ballY, w * 0.0055, 0, Math.PI * 2);
  ctx.fillStyle = '#ef4444';
  ctx.fill();

  ctx.fillStyle = 'rgba(0,0,0,0.52)';
  ctx.fillRect(w * 0.025, h * 0.04, 300, 28);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '600 12px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('DEMO CRICKET GROUND • ENABLE CAMERA IN CAMERA TAB', w * 0.025 + 10, h * 0.04 + 14);
}

function renderSquadCardOverlay(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  unit: number,
  palette: ThemePalette,
  match: CricketMatchState,
  batTeam: CricketTeam,
  bowlTeam: CricketTeam,
  teamA: CricketTeam,
  teamB: CricketTeam,
  mode: OverlayConfig['showSquadCard']
) {
  if (mode === 'none') return;
  ctx.save();

  const cardW = Math.round(760 * unit);
  const cardH = Math.round(450 * unit);
  const x = (canvasW - cardW) / 2;
  const y = (canvasH - cardH) / 2 - 20 * unit;

  drawRoundedRect(ctx, x, y, cardW, cardH, 14 * unit);
  ctx.fillStyle = palette.bg;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2 * unit;
  ctx.stroke();

  if (mode === 'teamA' || mode === 'teamB') {
    const team = mode === 'teamA' ? teamA : teamB;
    drawRoundedRect(ctx, x, y, cardW, 74 * unit, 14 * unit);
    ctx.fillStyle = team.primaryColor;
    ctx.fill();

    drawTeamBadge(ctx, x + 20 * unit, y + 13 * unit, 48 * unit, team);

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(24 * unit)}px Oswald, Inter, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${team.name.toUpperCase()} — PLAYING SQUAD`, x + 82 * unit, y + 30 * unit);

    ctx.font = `600 ${Math.round(13 * unit)}px Inter, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillText(`${match.tournamentName} • ${match.matchStage}`, x + 82 * unit, y + 54 * unit);

    const players = getPlayingPlayersForTeam(match, team).slice(0, 14);
    const colW = (cardW - 56 * unit) / 2;
    players.forEach((p, idx) => {
      const col = idx < 7 ? 0 : 1;
      const row = idx % 7;
      const px = x + 24 * unit + col * (colW + 12 * unit);
      const py = y + 96 * unit + row * 47 * unit;

      drawRoundedRect(ctx, px, py, colW, 39 * unit, 7 * unit);
      ctx.fillStyle = palette.scoreBg;
      ctx.fill();

      ctx.fillStyle = palette.accent;
      ctx.font = `700 ${Math.round(13 * unit)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(String(idx + 1).padStart(2, '0'), px + 12 * unit, py + 20 * unit);

      const tags = `${p.isCaptain ? ' (C)' : ''}${p.isKeeper ? ' (WK)' : ''}`;
      ctx.fillStyle = palette.text;
      ctx.font = `600 ${Math.round(15 * unit)}px Inter, sans-serif`;
      ctx.fillText(`${p.name}${tags}`, px + 40 * unit, py + 20 * unit);

      ctx.fillStyle = palette.mutedText;
      ctx.font = `700 ${Math.round(11 * unit)}px Inter, sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText(p.role, px + colW - 12 * unit, py + 20 * unit);
    });
  } else if (mode === 'matchSummary') {
    drawRoundedRect(ctx, x, y, cardW, 68 * unit, 14 * unit);
    ctx.fillStyle = batTeam.primaryColor;
    ctx.fill();
    drawTeamBadge(ctx, x + 20 * unit, y + 12 * unit, 44 * unit, batTeam);

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(23 * unit)}px Oswald, Inter, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `${batTeam.name.toUpperCase()}  ${match.innings.runs}/${match.innings.wickets}  (${formatOvers(match.innings.legalBalls)} OV)`,
      x + 78 * unit,
      y + 26 * unit
    );
    ctx.font = `600 ${Math.round(13 * unit)}px Inter, sans-serif`;
    ctx.fillText(
      `${match.tournamentName} • vs ${bowlTeam.name} ${match.firstInningsSummary ? `• 1st Inn: ${match.firstInningsSummary}` : ''}`,
      x + 78 * unit,
      y + 49 * unit
    );

    // Top Batters & Bowlers
    const batters = batTeam.players
      .filter((p) => match.innings.batterStats[p.id])
      .slice(0, 6);
    const bowlers = bowlTeam.players
      .filter((p) => match.innings.bowlerStats[p.id])
      .slice(0, 6);

    const halfW = (cardW - 60 * unit) / 2;
    ctx.fillStyle = palette.accent;
    ctx.font = `700 ${Math.round(13 * unit)}px Inter, sans-serif`;
    ctx.fillText('BATTING SCORECARD', x + 24 * unit, y + 92 * unit);
    ctx.fillText('BOWLING FIGURES', x + 36 * unit + halfW, y + 92 * unit);

    batters.forEach((p, idx) => {
      const st = match.innings.batterStats[p.id];
      const ry = y + 114 * unit + idx * 46 * unit;
      drawRoundedRect(ctx, x + 24 * unit, ry, halfW, 38 * unit, 7 * unit);
      ctx.fillStyle = palette.scoreBg;
      ctx.fill();

      ctx.fillStyle = palette.text;
      ctx.font = `600 ${Math.round(14 * unit)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(`${p.name}${st.isOut ? '' : '*'}`, x + 36 * unit, ry + 19 * unit);

      ctx.textAlign = 'right';
      ctx.font = `700 ${Math.round(14 * unit)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${st.runs} (${st.balls})`, x + 24 * unit + halfW - 12 * unit, ry + 19 * unit);
    });

    bowlers.forEach((p, idx) => {
      const st = match.innings.bowlerStats[p.id];
      const ry = y + 114 * unit + idx * 46 * unit;
      const bx = x + 36 * unit + halfW;
      drawRoundedRect(ctx, bx, ry, halfW, 38 * unit, 7 * unit);
      ctx.fillStyle = palette.scoreBg;
      ctx.fill();

      ctx.fillStyle = palette.text;
      ctx.font = `600 ${Math.round(14 * unit)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(p.name, bx + 12 * unit, ry + 19 * unit);

      ctx.textAlign = 'right';
      ctx.font = `700 ${Math.round(14 * unit)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${st.wickets}-${st.runs} (${formatOvers(st.balls)})`,
        bx + halfW - 12 * unit,
        ry + 19 * unit
      );
    });
  }

  ctx.restore();
}

export function renderCricketOverlay(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  match: CricketMatchState | null,
  teamA: CricketTeam | null,
  teamB: CricketTeam | null,
  visual: ScoreboardVisualConfig,
  overlay: OverlayConfig,
  nowMs: number,
  isRecording: boolean,
  isLive: boolean,
  viewerCount: number,
  tournamentMeta?: { name: string; venue?: string } | null
): ScoreboardBounds | null {
  const unit = canvasW / 1280;
  const palette = THEME_PALETTES[visual.theme];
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
  let bounds: ScoreboardBounds | null = null;

  // 1. Optional Top-Left Logo + Tournament Pill
  let leftStartX = Math.round(28 * unit);
  const leftLogoImg = getCachedImage(overlay.leftCornerLogoDataUrl);
  if (leftLogoImg) {
    ctx.save();
    const maxH = Math.round(54 * unit);
    const ratio = (leftLogoImg.naturalWidth || 1) / (leftLogoImg.naturalHeight || 1);
    const drawW = Math.min(Math.round(130 * unit), maxH * ratio);
    const drawH = drawW / ratio;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 8 * unit;
    ctx.drawImage(leftLogoImg, leftStartX, Math.round(22 * unit), drawW, drawH);
    ctx.restore();
    leftStartX += Math.round(drawW + 14 * unit);
  }

  if (match && match.tournamentName.trim()) {
    ctx.save();
    const superSuffix = match.superOverCount
      ? `  •  SUPER OVER${match.superOverCount > 1 ? ` ${match.superOverCount}` : ''}`
      : '';
    const stageSuffix = match.matchStage.trim() ? `  •  ${match.matchStage.toUpperCase()}` : '';
    const label = `${match.tournamentName.toUpperCase()}${stageSuffix}${superSuffix}`;
    ctx.font = `700 ${Math.round(12 * unit)}px Inter, sans-serif`;
    const tw = Math.min(canvasW * 0.44, ctx.measureText(label).width + 26 * unit);
    const tx = leftStartX;
    const ty = Math.round(28 * unit);
    drawRoundedRect(ctx, tx, ty, tw, 30 * unit, 6 * unit);
    ctx.fillStyle = 'rgba(10, 15, 28, 0.82)';
    ctx.fill();
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.2 * unit;
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, tx + 13 * unit, ty + 15.5 * unit, tw - 20 * unit);
    ctx.restore();
  }

  // 2. Top-Right Corner Team Logo (Always Shown) + LIVE Badge Below Logo (No REC badge on screen)
  void isRecording;
  {
    const rightEdge = canvasW - Math.round(28 * unit);
    const rightTopY = Math.round(22 * unit);
    const rightLogoImg = getCachedImage(
      overlay.rightCornerLogoDataUrl || overlay.watermarkDataUrl
    );
    let rightLogoCenterX: number | null = null;
    let liveTopY = Math.round(28 * unit);

    if (rightLogoImg) {
      ctx.save();
      const maxH = Math.round(56 * unit);
      const ratio = (rightLogoImg.naturalWidth || 1) / (rightLogoImg.naturalHeight || 1);
      const drawW = Math.min(Math.round(140 * unit), maxH * ratio);
      const drawH = drawW / ratio;
      const lx = rightEdge - drawW;
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 8 * unit;
      ctx.drawImage(rightLogoImg, lx, rightTopY, drawW, drawH);
      ctx.restore();
      rightLogoCenterX = lx + drawW / 2;
      liveTopY = Math.round(rightTopY + drawH + 8 * unit);
    }

    if (overlay.showLiveBadge || isLive) {
      ctx.save();
      const text = overlay.liveBadgeText.trim() || 'LIVE';
      const viewerPart =
        overlay.showViewerCount && isLive ? `  •  ${viewerCount} WATCHING` : '';
      ctx.font = `800 ${Math.round(12 * unit)}px Inter, sans-serif`;
      const textW = ctx.measureText(text + viewerPart).width;
      const liveW = Math.round(32 * unit + textW);
      const liveH = Math.round(26 * unit);

      let badgeX = rightEdge - liveW;
      if (rightLogoCenterX !== null) {
        badgeX = Math.min(rightEdge - liveW, rightLogoCenterX - liveW / 2);
      }

      drawRoundedRect(ctx, badgeX, liveTopY, liveW, liveH, 6 * unit);
      ctx.fillStyle = isLive ? 'rgba(220, 38, 38, 0.94)' : 'rgba(15, 23, 42, 0.85)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(badgeX + 13 * unit, liveTopY + liveH / 2, 4 * unit, 0, Math.PI * 2);
      ctx.fillStyle = isLive ? '#ffffff' : '#ef4444';
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text + viewerPart, badgeX + 22 * unit, liveTopY + liveH / 2 + 1);
      ctx.restore();
    }
  }

  // 4. Score HUD Area: Break HUD / Pre-Match Toss HUD / Live Main Scorecard
  if (visual.showScoreboard) {
    const s = unit * visual.scale;
    const isBreakMode = !match || !batTeam || !bowlTeam || overlay.hudMode === 'break';

    if (isBreakMode) {
      const isCorner = visual.template === 'corner-bug';
      const boxW = Math.round((isCorner ? 440 : 940) * s);
      const boxH = Math.round((isCorner ? 92 : 80) * s);
      const { x, y } = resolveOrigin(visual, canvasW, canvasH, boxW, boxH, overlay.showTicker);
      bounds = { x, y, width: boxW, height: boxH };

      ctx.save();
      ctx.globalAlpha = visual.opacity;

      drawRoundedRect(ctx, x, y, boxW, boxH, 10 * s);
      const bgGrad = ctx.createLinearGradient(x, y, x + boxW, y);
      bgGrad.addColorStop(0, '#050b18');
      bgGrad.addColorStop(0.5, '#0c1d3e');
      bgGrad.addColorStop(1, '#050b18');
      ctx.fillStyle = bgGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.75)';
      ctx.lineWidth = 1.8 * s;
      ctx.stroke();

      // Side accent stripes
      ctx.fillStyle = '#f97316';
      drawRoundedRect(ctx, x + 5 * s, y + 8 * s, 6 * s, boxH - 16 * s, 3 * s);
      ctx.fill();
      drawRoundedRect(ctx, x + boxW - 11 * s, y + 8 * s, 6 * s, boxH - 16 * s, 3 * s);
      ctx.fill();

      const mainHeading =
        overlay.breakHeading?.trim() ||
        tournamentMeta?.name?.trim() ||
        'BAJRANG PRO CAM LIVE';
      const subHeading =
        overlay.breakSubheading?.trim() ||
        (tournamentMeta?.venue?.trim()
          ? `${tournamentMeta.venue}  •  Match Break`
          : 'Live Cricket Coverage  •  Next Match Coming Soon');

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round((isCorner ? 20 : 28) * s)}px Oswald, Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mainHeading.toUpperCase(), x + boxW / 2, y + boxH * 0.36, boxW - 36 * s);

      ctx.fillStyle = '#fdba74';
      ctx.font = `600 ${Math.round((isCorner ? 12 : 14) * s)}px Inter, sans-serif`;
      ctx.fillText(subHeading, x + boxW / 2, y + boxH * 0.71, boxW - 36 * s);

      ctx.restore();
    } else if (match.phase === 'pre-match' && teamA && teamB) {
      const isCorner = visual.template === 'corner-bug';
      const boxW = Math.round((isCorner ? 480 : 1100) * s);
      const boxH = Math.round((isCorner ? 116 : 86) * s);
      const { x, y } = resolveOrigin(visual, canvasW, canvasH, boxW, boxH, overlay.showTicker);
      bounds = { x, y, width: boxW, height: boxH };

      ctx.save();
      ctx.globalAlpha = visual.opacity;

      drawRoundedRect(ctx, x, y, boxW, boxH, 10 * s);
      ctx.fillStyle = palette.bg;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.6 * s;
      ctx.stroke();

      const sideW = Math.round((isCorner ? 130 : 300) * s);

      // Left: Team A
      drawRoundedRect(ctx, x + 6 * s, y + 6 * s, sideW, boxH - 12 * s, 8 * s);
      ctx.fillStyle = teamA.primaryColor;
      ctx.fill();
      drawTeamBadge(
        ctx,
        x + 14 * s,
        y + (boxH - (isCorner ? 34 : 46) * s) / 2,
        (isCorner ? 34 : 46) * s,
        teamA
      );
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round((isCorner ? 16 : 21) * s)}px Oswald, Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        (isCorner ? teamA.shortName : teamA.name).toUpperCase().slice(0, 16),
        x + (isCorner ? 56 : 70) * s,
        y + boxH / 2
      );

      // Right: Team B
      const rx = x + boxW - sideW - 6 * s;
      drawRoundedRect(ctx, rx, y + 6 * s, sideW, boxH - 12 * s, 8 * s);
      ctx.fillStyle = teamB.primaryColor;
      ctx.fill();
      drawTeamBadge(
        ctx,
        rx + sideW - (isCorner ? 42 : 54) * s,
        y + (boxH - (isCorner ? 34 : 46) * s) / 2,
        (isCorner ? 34 : 46) * s,
        teamB
      );
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round((isCorner ? 16 : 21) * s)}px Oswald, Inter, sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText(
        (isCorner ? teamB.shortName : teamB.name).toUpperCase().slice(0, 16),
        rx + sideW - (isCorner ? 50 : 64) * s,
        y + boxH / 2
      );

      // Center: Tournament Details + VS + Toss Info
      const cx = x + boxW / 2;
      const tourParts = [
        match.tournamentName,
        match.matchStage,
        `${match.maxOvers} OV`,
        match.venue
      ]
        .filter(Boolean)
        .join('  •  ');
      ctx.fillStyle = palette.mutedText;
      ctx.font = `700 ${Math.round((isCorner ? 10 : 12) * s)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(tourParts.toUpperCase(), cx, y + boxH * 0.23);

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round((isCorner ? 17 : 22) * s)}px Oswald, Inter, sans-serif`;
      ctx.fillText(
        `${teamA.shortName.toUpperCase()}   VS   ${teamB.shortName.toUpperCase()}`,
        cx,
        y + boxH * 0.5
      );

      const tossTeam = match.tossWinnerId === teamA.id ? teamA : teamB;
      const tossLine = `${tossTeam.name.toUpperCase()} WON THE TOSS & CHOSE TO ${match.tossDecision.toUpperCase()} FIRST`;
      ctx.fillStyle = '#fb923c';
      ctx.font = `700 ${Math.round((isCorner ? 10 : 12) * s)}px Inter, sans-serif`;
      ctx.fillText(tossLine, cx, y + boxH * 0.78);

      ctx.restore();
    } else if (isFirstInningsFinished(match) && teamA && teamB) {
      const isCorner = visual.template === 'corner-bug';
      const boxW = Math.round((isCorner ? 480 : 1100) * s);
      const boxH = Math.round((isCorner ? 116 : 86) * s);
      const { x, y } = resolveOrigin(visual, canvasW, canvasH, boxW, boxH, overlay.showTicker);
      bounds = { x, y, width: boxW, height: boxH };

      ctx.save();
      ctx.globalAlpha = visual.opacity;

      drawRoundedRect(ctx, x, y, boxW, boxH, 10 * s);
      ctx.fillStyle = palette.bg;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.6 * s;
      ctx.stroke();

      const sideW = Math.round((isCorner ? 130 : 280) * s);
      const targetRuns = match.innings.runs + 1;

      // Left: 1st Innings Batting Team & Final Score
      drawRoundedRect(ctx, x + 6 * s, y + 6 * s, sideW, boxH - 12 * s, 8 * s);
      ctx.fillStyle = batTeam.primaryColor;
      ctx.fill();
      drawTeamBadge(
        ctx,
        x + 14 * s,
        y + (boxH - (isCorner ? 34 : 44) * s) / 2,
        (isCorner ? 34 : 44) * s,
        batTeam
      );
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round((isCorner ? 14 : 18) * s)}px Oswald, Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `${batTeam.shortName.toUpperCase()} ${match.innings.runs}/${match.innings.wickets}`,
        x + (isCorner ? 54 : 66) * s,
        y + boxH * 0.38,
        sideW - (isCorner ? 60 : 74) * s
      );
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `600 ${Math.round((isCorner ? 11 : 12) * s)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${formatOvers(match.innings.legalBalls)}/${match.maxOvers} OV`,
        x + (isCorner ? 54 : 66) * s,
        y + boxH * 0.68
      );

      // Right: Chasing Team & Target
      const rx = x + boxW - sideW - 6 * s;
      drawRoundedRect(ctx, rx, y + 6 * s, sideW, boxH - 12 * s, 8 * s);
      ctx.fillStyle = bowlTeam.primaryColor;
      ctx.fill();
      drawTeamBadge(
        ctx,
        rx + sideW - (isCorner ? 42 : 52) * s,
        y + (boxH - (isCorner ? 34 : 44) * s) / 2,
        (isCorner ? 34 : 44) * s,
        bowlTeam
      );
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round((isCorner ? 14 : 18) * s)}px Oswald, Inter, sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText(
        bowlTeam.shortName.toUpperCase(),
        rx + sideW - (isCorner ? 48 : 62) * s,
        y + boxH * 0.38,
        sideW - (isCorner ? 56 : 70) * s
      );
      ctx.fillStyle = '#fde047';
      ctx.font = `700 ${Math.round((isCorner ? 11 : 13) * s)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `TARGET ${targetRuns}`,
        rx + sideW - (isCorner ? 48 : 62) * s,
        y + boxH * 0.68
      );

      // Center: Tournament Details + Innings Break + Target Equation
      const cx = x + boxW / 2;
      const centerMaxW = Math.max(120 * s, boxW - sideW * 2 - 28 * s);
      const tourParts = [
        match.tournamentName,
        match.matchStage,
        match.superOverCount
          ? match.superOverCount > 1
            ? `SUPER OVER ${match.superOverCount}`
            : 'SUPER OVER'
          : '',
        `${match.maxOvers} OV`,
        match.venue
      ]
        .filter(Boolean)
        .join('  •  ');
      ctx.fillStyle = palette.mutedText;
      ctx.font = `700 ${Math.round((isCorner ? 10 : 12) * s)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(tourParts.toUpperCase(), cx, y + boxH * 0.23, centerMaxW);

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round((isCorner ? 16 : 21) * s)}px Oswald, Inter, sans-serif`;
      ctx.fillText(
        `${match.superOverCount ? 'SUPER OVER  •  ' : ''}INNINGS BREAK`,
        cx,
        y + boxH * 0.5,
        centerMaxW
      );

      const needLine = `${bowlTeam.name.toUpperCase()} NEED ${targetRuns} ${
        targetRuns === 1 ? 'RUN' : 'RUNS'
      }${match.maxOvers > 0 ? ` IN ${match.maxOvers * 6} BALLS` : ''} TO WIN`;
      ctx.fillStyle = '#fb923c';
      ctx.font = `700 ${Math.round((isCorner ? 10 : 13) * s)}px Inter, sans-serif`;
      ctx.fillText(needLine, cx, y + boxH * 0.78, centerMaxW);

      ctx.restore();
    } else {
      const oversFloat = match.innings.legalBalls / 6;
      const crr = oversFloat > 0 ? (match.innings.runs / oversFloat).toFixed(2) : '0.00';
      const ballsLeft = Math.max(0, match.maxOvers * 6 - match.innings.legalBalls);
      const runsNeed = Math.max(0, match.targetRuns - match.innings.runs);

      const strikerLine = formatBatterLine(match, batTeam, match.innings.strikerId, true);
      const nonStrikerLine = formatBatterLine(match, batTeam, match.innings.nonStrikerId, false);
      const bowlerLine = formatBowlerLine(match, bowlTeam, match.innings.bowlerId);

      ctx.save();
      ctx.globalAlpha = visual.opacity;

    if (visual.template === 'tv-strip' || visual.template === 'top-bar') {
      const boxW = Math.round(1140 * s);
      const boxH = Math.round(74 * s);
      const { x, y } = resolveOrigin(visual, canvasW, canvasH, boxW, boxH, overlay.showTicker);
      bounds = { x, y, width: boxW, height: boxH };

      drawRoundedRect(ctx, x, y, boxW, boxH, 10 * s);
      ctx.fillStyle = palette.bg;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.5 * s;
      ctx.stroke();

      // Left Team Score Block
      const scoreBlockW = Math.round(285 * s);
      drawRoundedRect(ctx, x + 6 * s, y + 6 * s, scoreBlockW, boxH - 12 * s, 8 * s);
      ctx.fillStyle = batTeam.primaryColor;
      ctx.fill();

      drawTeamBadge(ctx, x + 14 * s, y + 14 * s, 46 * s, batTeam);

      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(13 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `${batTeam.shortName.toUpperCase()} vs ${bowlTeam.shortName.toUpperCase()}`,
        x + 68 * s,
        y + 22 * s
      );

      ctx.font = `800 ${Math.round(28 * s)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `${match.innings.runs}-${match.innings.wickets}`,
        x + 68 * s,
        y + 50 * s
      );

      ctx.font = `700 ${Math.round(13 * s)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(
        `${formatOvers(match.innings.legalBalls)}/${match.maxOvers}`,
        x + scoreBlockW - 6 * s,
        y + 52 * s
      );
      ctx.font = `600 ${Math.round(11 * s)}px Inter, sans-serif`;
      ctx.fillText(`CRR ${crr}`, x + scoreBlockW - 6 * s, y + 22 * s);

      // Middle-Left: Batters
      const batX = x + scoreBlockW + 22 * s;
      ctx.textAlign = 'left';
      ctx.fillStyle = palette.text;
      ctx.font = `700 ${Math.round(15 * s)}px Inter, sans-serif`;
      ctx.fillText(strikerLine, batX, y + 25 * s);

      ctx.fillStyle = palette.mutedText;
      ctx.font = `600 ${Math.round(14 * s)}px Inter, sans-serif`;
      ctx.fillText(nonStrikerLine, batX, y + 51 * s);

      // Divider
      const divX = x + scoreBlockW + 280 * s;
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.2 * s;
      ctx.beginPath();
      ctx.moveTo(divX, y + 12 * s);
      ctx.lineTo(divX, y + boxH - 12 * s);
      ctx.stroke();

      // Right: Last 6 Balls
      const balls = match.innings.recentBalls.slice(-6);
      const rightEdge = x + boxW - 14 * s;
      const startBallX = rightEdge - Math.max(1, balls.length) * 34 * s;

      // Middle-Right: Bowler + Chase/Status
      const bowlX = divX + 18 * s;
      drawTeamBadge(ctx, bowlX, y + 15 * s, 22 * s, bowlTeam);
      ctx.fillStyle = palette.text;
      ctx.font = `700 ${Math.round(15 * s)}px Inter, sans-serif`;
      ctx.fillText(bowlerLine, bowlX + 30 * s, y + 26 * s);

      ctx.fillStyle = match.resultMessage
        ? match.resultWinnerId
          ? '#4ade80'
          : '#fbbf24'
        : match.targetRuns > 0
        ? '#fde047'
        : palette.accent;
      ctx.font = `700 ${Math.round(13 * s)}px Inter, sans-serif`;
      const resultStagePrefix = match.matchStage.trim()
        ? `${match.matchStage.toUpperCase()}  •  `
        : '';
      const statusLine = match.resultMessage
        ? `${resultStagePrefix}${match.resultMessage.toUpperCase()}`
        : match.targetRuns > 0
        ? `NEED ${runsNeed} RUNS FROM ${ballsLeft} BALLS (TARGET ${match.targetRuns})`
        : `${match.matchStatusText}  •  EXTRAS ${match.innings.extras.wides + match.innings.extras.noBalls + match.innings.extras.byes}`;
      const statusMaxW = Math.max(120 * s, startBallX - bowlX - 16 * s);
      ctx.fillText(statusLine, bowlX, y + 52 * s, statusMaxW);

      ctx.fillStyle = palette.mutedText;
      ctx.font = `700 ${Math.round(10 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText('THIS OVER / RECENT', rightEdge, y + 18 * s);
      balls.forEach((b, idx) => {
        const bx = startBallX + idx * 34 * s;
        const by = y + 31 * s;
        const up = b.toUpperCase();
        const isW = up === 'W';
        const isBoundary = b === '4' || b === '6';
        const isExtra = up.startsWith('WD') || up.startsWith('NB') || up.startsWith('B');

        ctx.beginPath();
        ctx.arc(bx + 15 * s, by + 15 * s, 14 * s, 0, Math.PI * 2);
        ctx.fillStyle = isW
          ? '#dc2626'
          : isBoundary
          ? '#16a34a'
          : isExtra
          ? '#d97706'
          : palette.scoreBg;
        ctx.fill();

        ctx.fillStyle = isW || isBoundary || isExtra ? '#ffffff' : palette.text;
        const ballFontPx =
          b.length >= 5
            ? Math.round(8 * s)
            : b.length === 4
            ? Math.round(9 * s)
            : b.length === 3
            ? Math.round(10 * s)
            : Math.round(12 * s);
        ctx.font = `700 ${ballFontPx}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b, bx + 15 * s, by + 16 * s, 26 * s);
      });
    } else if (visual.template === 'corner-bug') {
      const boxW = Math.round(410 * s);
      const boxH = Math.round(112 * s);
      const { x, y } = resolveOrigin(visual, canvasW, canvasH, boxW, boxH, overlay.showTicker);
      bounds = { x, y, width: boxW, height: boxH };

      drawRoundedRect(ctx, x, y, boxW, boxH, 10 * s);
      ctx.fillStyle = palette.bg;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.5 * s;
      ctx.stroke();

      // Top bar
      drawRoundedRect(ctx, x + 6 * s, y + 6 * s, boxW - 12 * s, 46 * s, 7 * s);
      ctx.fillStyle = batTeam.primaryColor;
      ctx.fill();
      drawTeamBadge(ctx, x + 14 * s, y + 12 * s, 34 * s, batTeam);

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(22 * s)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        `${batTeam.shortName} ${match.innings.runs}/${match.innings.wickets}`,
        x + 56 * s,
        y + 30 * s
      );

      ctx.font = `700 ${Math.round(14 * s)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(
        `${formatOvers(match.innings.legalBalls)} (${match.maxOvers}) • CRR ${crr}`,
        x + boxW - 16 * s,
        y + 30 * s
      );

      // Batters & Bowler
      ctx.textAlign = 'left';
      ctx.fillStyle = palette.text;
      ctx.font = `600 ${Math.round(13 * s)}px Inter, sans-serif`;
      ctx.fillText(strikerLine, x + 14 * s, y + 71 * s);
      ctx.fillStyle = palette.mutedText;
      ctx.fillText(nonStrikerLine, x + 14 * s, y + 94 * s);

      ctx.textAlign = 'right';
      ctx.fillStyle = palette.accent;
      ctx.font = `600 ${Math.round(12 * s)}px Inter, sans-serif`;
      ctx.fillText(bowlerLine, x + boxW - 14 * s, y + 71 * s);
      ctx.fillStyle = match.resultMessage
        ? match.resultWinnerId
          ? '#4ade80'
          : '#fbbf24'
        : match.targetRuns > 0
        ? '#fde047'
        : palette.mutedText;
      ctx.fillText(
        match.resultMessage
          ? `${match.matchStage ? `${match.matchStage} • ` : ''}${match.resultMessage}`
          : match.targetRuns > 0
          ? `Need ${runsNeed} off ${ballsLeft}b`
          : `vs ${bowlTeam.shortName}`,
        x + boxW - 14 * s,
        y + 94 * s,
        boxW * 0.52
      );
      }

      ctx.restore();
    }
  }

  // 5. Squad / Scorecard Card Overlay
  if (match && batTeam && bowlTeam && teamA && teamB) {
    renderSquadCardOverlay(
      ctx,
      canvasW,
      canvasH,
      unit,
      palette,
      match,
      batTeam,
      bowlTeam,
      teamA,
      teamB,
      overlay.showSquadCard
    );
  }

  // 6. Lower-Third Card
  if (overlay.showLowerThird && (overlay.lowerThirdTitle || overlay.lowerThirdSubtitle)) {
    ctx.save();
    const lw = Math.round(460 * unit);
    const lh = Math.round(64 * unit);
    const lx = Math.round(28 * unit);
    const ly = canvasH - Math.round((overlay.showTicker ? 140 : 108) * unit);

    drawRoundedRect(ctx, lx, ly, lw, lh, 8 * unit);
    ctx.fillStyle = palette.bg;
    ctx.fill();
    ctx.fillStyle = batTeam?.primaryColor || palette.accent;
    ctx.fillRect(lx, ly, 6 * unit, lh);

    ctx.fillStyle = palette.text;
    ctx.font = `700 ${Math.round(19 * unit)}px Oswald, Inter, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(overlay.lowerThirdTitle.toUpperCase(), lx + 18 * unit, ly + 23 * unit);

    ctx.fillStyle = palette.mutedText;
    ctx.font = `500 ${Math.round(13 * unit)}px Inter, sans-serif`;
    ctx.fillText(overlay.lowerThirdSubtitle, lx + 18 * unit, ly + 46 * unit);
    ctx.restore();
  }

  // 7. Bottom Scrolling Ticker
  if (overlay.showTicker && overlay.tickerText.trim()) {
    ctx.save();
    const th = Math.round(32 * unit);
    const ty = canvasH - th;
    ctx.fillStyle = 'rgba(8, 12, 22, 0.94)';
    ctx.fillRect(0, ty, canvasW, th);
    ctx.fillStyle = batTeam?.primaryColor || palette.accent;
    ctx.fillRect(0, ty, canvasW, 2 * unit);

    const tagW = Math.round(136 * unit);
    ctx.fillStyle = batTeam?.primaryColor || palette.accent;
    ctx.fillRect(0, ty, tagW, th);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(12 * unit)}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CRICKET LIVE', tagW / 2, ty + th / 2 + 1);

    ctx.beginPath();
    ctx.rect(tagW, ty, canvasW - tagW, th);
    ctx.clip();

    const scoreSuffix =
      match && batTeam && bowlTeam
        ? `   •   ${batTeam.name} ${match.innings.runs}/${match.innings.wickets} (${formatOvers(match.innings.legalBalls)} ov) vs ${bowlTeam.name}   •   `
        : '   •   ';
    const text = `   ${overlay.tickerText.trim()}${scoreSuffix}`;
    ctx.font = `600 ${Math.round(13 * unit)}px Inter, sans-serif`;
    const textW = ctx.measureText(text).width;
    const speed = 90 * unit;
    const offset = ((nowMs / 1000) * speed) % textW;

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    for (let drawX = tagW - offset; drawX < canvasW; drawX += textW) {
      ctx.fillText(text, drawX, ty + th / 2 + 1);
    }
    ctx.restore();
  }

  // 8. Celebration Event Banner
  if (overlay.activeBanner && nowMs < overlay.activeBanner.expiresAt) {
    const banner = overlay.activeBanner;

    if (banner.variant === 'scorecard-swipe') {
      const s = unit * visual.scale;
      const fallbackW = Math.round(1140 * s);
      const fallbackH = Math.round(74 * s);
      const fallbackOrigin = resolveOrigin(
        { ...visual, position: 'bottom-center' },
        canvasW,
        canvasH,
        fallbackW,
        fallbackH,
        overlay.showTicker
      );
      const target: ScoreboardBounds = bounds || {
        x: fallbackOrigin.x,
        y: fallbackOrigin.y,
        width: fallbackW,
        height: fallbackH
      };

      const totalDur = Math.max(800, banner.expiresAt - banner.startedAt);
      const elapsed = Math.max(0, nowMs - banner.startedAt);
      const inDur = 380;
      const outDur = 380;

      let offsetX = 0;
      if (elapsed < inDur) {
        const t = elapsed / inDur;
        const ease = 1 - Math.pow(1 - t, 3);
        offsetX = -target.width * (1 - ease);
      } else if (elapsed > totalDur - outDur) {
        const t = Math.min(1, (elapsed - (totalDur - outDur)) / outDur);
        const ease = t * t * t;
        offsetX = target.width * ease;
      }

      ctx.save();
      drawRoundedRect(ctx, target.x, target.y, target.width, target.height, 10 * s);
      ctx.clip();

      const drawX = target.x + offsetX;
      const grad = ctx.createLinearGradient(drawX, target.y, drawX + target.width, target.y);
      grad.addColorStop(0, banner.accentColor);
      grad.addColorStop(0.28, '#0b1224');
      grad.addColorStop(0.72, '#0b1224');
      grad.addColorStop(1, banner.accentColor);

      ctx.fillStyle = grad;
      ctx.fillRect(drawX, target.y, target.width, target.height);

      // Subtle animated gloss sweep during hold
      const sweepProgress = ((elapsed / 1200) % 1.4) - 0.2;
      const sweepX = drawX + target.width * sweepProgress;
      const gloss = ctx.createLinearGradient(sweepX - 70 * s, target.y, sweepX + 70 * s, target.y);
      gloss.addColorStop(0, 'rgba(255,255,255,0)');
      gloss.addColorStop(0.5, 'rgba(255,255,255,0.16)');
      gloss.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gloss;
      ctx.fillRect(drawX, target.y, target.width, target.height);

      // Leading/trailing accent bars
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(drawX, target.y, 6 * s, target.height);
      ctx.fillRect(drawX + target.width - 6 * s, target.y, 6 * s, target.height);

      // Headline & subtext centered over the scorecard
      const isCompact = target.width < 520 * s;
      const titleSize = Math.round((isCompact ? 28 : 34) * s);
      const subSize = Math.round((isCompact ? 12 : 14) * s);
      const hasSub = Boolean(banner.subtext);

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${titleSize}px Oswald, Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 8;
      ctx.fillText(
        banner.text.toUpperCase(),
        drawX + target.width / 2,
        target.y + (hasSub ? target.height * 0.39 : target.height * 0.52),
        target.width - 28 * s
      );

      if (hasSub) {
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
        ctx.font = `600 ${subSize}px Inter, sans-serif`;
        ctx.fillText(
          banner.subtext,
          drawX + target.width / 2,
          target.y + target.height * 0.74,
          target.width - 28 * s
        );
      }

      ctx.restore();

      // Crisp outer border on scorecard frame
      ctx.save();
      drawRoundedRect(ctx, target.x, target.y, target.width, target.height, 10 * s);
      ctx.strokeStyle = banner.accentColor;
      ctx.lineWidth = 2.5 * s;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      const remaining = (banner.expiresAt - nowMs) / 1000;
      ctx.globalAlpha = Math.min(1, remaining * 2);

      const bw = Math.round(520 * unit);
      const bh = Math.round(92 * unit);
      const bx = (canvasW - bw) / 2;
      const by = Math.round(canvasH * 0.2);

      drawRoundedRect(ctx, bx, by, bw, bh, 14 * unit);
      ctx.fillStyle = 'rgba(10, 14, 24, 0.93)';
      ctx.fill();
      ctx.strokeStyle = banner.accentColor;
      ctx.lineWidth = 3 * unit;
      ctx.stroke();

      ctx.fillStyle = banner.accentColor;
      ctx.font = `800 ${Math.round(38 * unit)}px Oswald, Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(banner.text.toUpperCase(), bx + bw / 2, by + 37 * unit);

      if (banner.subtext) {
        ctx.fillStyle = '#f8fafc';
        ctx.font = `600 ${Math.round(15 * unit)}px Inter, sans-serif`;
        ctx.fillText(banner.subtext, bx + bw / 2, by + 69 * unit);
      }
      ctx.restore();
    }
  }

  // 9. LBW / DRS Ball-Tracking Overlay
  if (overlay.activeLbw) {
    const cardW = Math.round(860 * unit);
    const cardH = Math.round(376 * unit);
    const cx = Math.round((canvasW - cardW) / 2);
    const cy = Math.round(canvasH - cardH - (overlay.showTicker ? 135 : 102) * unit);
    drawLbwHawkEyeCard(ctx, cx, cy, cardW, cardH, overlay.activeLbw, nowMs);
  }

  return bounds;
}

/**
 * Draws the animated TV-broadcast 3D Hawk-Eye LBW Ball Tracking graphic inside the given rectangle.
 * Shared between the live broadcast canvas and the LBW Detection modal preview.
 */
export function drawLbwHawkEyeCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  lbw: LbwReviewOverlay,
  nowMs: number
): void {
  const s = w / 860;
  const elapsed = Math.max(0, nowMs - lbw.startedAt);
  const progress = Math.min(1, elapsed / 2100);

  ctx.save();
  // Outer Broadcast Frame with metallic bevel
  drawRoundedRect(ctx, x, y, w, h, 14 * s);
  const bg = ctx.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, 'rgba(5, 11, 28, 0.97)');
  bg.addColorStop(1, 'rgba(2, 6, 16, 0.98)');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(249, 115, 22, 0.9)';
  ctx.lineWidth = 2.2 * s;
  ctx.stroke();

  // Header Bar
  const hdrH = Math.round(42 * s);
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 14 * s);
  ctx.clip();
  const hdrGrad = ctx.createLinearGradient(x, y, x + w, y);
  hdrGrad.addColorStop(0, '#091533');
  hdrGrad.addColorStop(0.5, '#132a5c');
  hdrGrad.addColorStop(1, '#091533');
  ctx.fillStyle = hdrGrad;
  ctx.fillRect(x, y, w, hdrH);
  ctx.fillStyle = '#f97316';
  ctx.fillRect(x, y + hdrH - 2 * s, w, 2.2 * s);
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${Math.round(16 * s)}px Oswald, Inter, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`BALL TRACKING  •  BALL ${lbw.ballCode}`, x + 16 * s, y + hdrH / 2);

  ctx.fillStyle = '#fdba74';
  ctx.font = `700 ${Math.round(12 * s)}px Inter, sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText(
    `${lbw.bowlerName.toUpperCase()} TO ${lbw.batterName.toUpperCase()} (${lbw.handedness})`,
    x + w - 16 * s,
    y + hdrH / 2,
    w * 0.56
  );

  // Left: 3D Stadium & Pitch Viewport
  const pitchPad = Math.round(13 * s);
  const pitchX = x + pitchPad;
  const pitchY = y + hdrH + pitchPad;
  const pitchW = Math.round(w * 0.57);
  const pitchH = h - hdrH - pitchPad * 2;

  ctx.save();
  drawRoundedRect(ctx, pitchX, pitchY, pitchW, pitchH, 10 * s);
  ctx.clip();

  // 1. Night Stadium Backdrop + Floodlight Halo
  const skyGrad = ctx.createLinearGradient(0, pitchY, 0, pitchY + pitchH);
  skyGrad.addColorStop(0, '#040a18');
  skyGrad.addColorStop(0.24, '#0c1c36');
  skyGrad.addColorStop(0.26, '#0a2617');
  skyGrad.addColorStop(1, '#103b22');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(pitchX, pitchY, pitchW, pitchH);

  // Subtle floodlights at far horizon corners
  const horizonY = pitchY + pitchH * 0.24;
  [pitchX + pitchW * 0.16, pitchX + pitchW * 0.84].forEach((fx) => {
    const halo = ctx.createRadialGradient(fx, pitchY + 18 * s, 2 * s, fx, pitchY + 18 * s, 72 * s);
    halo.addColorStop(0, 'rgba(224, 242, 254, 0.45)');
    halo.addColorStop(0.35, 'rgba(56, 189, 248, 0.14)');
    halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(fx - 72 * s, pitchY, 144 * s, 96 * s);
  });

  // Horizon spectator stand silhouette
  ctx.fillStyle = 'rgba(2, 6, 16, 0.72)';
  ctx.fillRect(pitchX, horizonY - 12 * s, pitchW, 13 * s);

  const cx = pitchX + pitchW / 2;
  const farY = horizonY + 2 * s;
  const nearY = pitchY + pitchH;
  const farHalfW = 42 * s;
  const nearHalfW = 165 * s;

  // Mowed turf perspective stripes left & right of pitch
  for (let i = 0; i < 6; i++) {
    const y0 = farY + ((nearY - farY) * i) / 6;
    const y1 = farY + ((nearY - farY) * (i + 1)) / 6;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(22, 101, 52, 0.34)' : 'rgba(6, 78, 59, 0.22)';
    ctx.fillRect(pitchX, y0, pitchW, y1 - y0);
  }

  // 2. Realistic Textured Cricket Pitch Strip
  ctx.beginPath();
  ctx.moveTo(cx - farHalfW, farY);
  ctx.lineTo(cx + farHalfW, farY);
  ctx.lineTo(cx + nearHalfW, nearY);
  ctx.lineTo(cx - nearHalfW, nearY);
  ctx.closePath();
  const pitchGrad = ctx.createLinearGradient(0, farY, 0, nearY);
  pitchGrad.addColorStop(0, '#5e4d37');
  pitchGrad.addColorStop(0.45, '#8c7454');
  pitchGrad.addColorStop(1, '#b59a72');
  ctx.fillStyle = pitchGrad;
  ctx.fill();

  // Subtle worn pitch wear patches near good length
  const wearGrad = ctx.createRadialGradient(cx, farY + (nearY - farY) * 0.45, 4 * s, cx, farY + (nearY - farY) * 0.45, 48 * s);
  wearGrad.addColorStop(0, 'rgba(68, 52, 34, 0.35)');
  wearGrad.addColorStop(1, 'rgba(68, 52, 34, 0)');
  ctx.fillStyle = wearGrad;
  ctx.fill();

  // Helper: map 3D cricket coordinates (offsetCm, distFromStumpsM, heightCm) -> screen 2D point
  const mapPoint = (offsetCm: number, distM: number, heightCm: number) => {
    const zNorm = Math.max(0, Math.min(1, distM / 11.2));
    const groundBaseY = nearY - 40 * s;
    const groundY = groundBaseY - zNorm * (groundBaseY - farY);
    const scaleAtZ = 1 - zNorm * 0.72;
    const pxPerCm = (4.35 * s) * scaleAtZ;
    const sx = cx + offsetCm * pxPerCm;
    const sy = groundY - heightCm * (1.26 * s * scaleAtZ);
    return { sx, sy, groundY, scale: scaleAtZ };
  };

  // White Pitch Crease Markings (Popping, Bowling, Return Creases)
  const drawCreaseLine = (distM: number, halfWidthCm: number, alpha = 0.78) => {
    const l = mapPoint(-halfWidthCm, distM, 0);
    const r = mapPoint(halfWidthCm, distM, 0);
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.lineWidth = Math.max(1, 2 * l.scale * s);
    ctx.beginPath();
    ctx.moveTo(l.sx, l.groundY);
    ctx.lineTo(r.sx, r.groundY);
    ctx.stroke();
  };
  drawCreaseLine(0, 132, 0.65); // Bowling crease
  drawCreaseLine(1.22, 180, 0.85); // Popping crease
  drawCreaseLine(10.0, 132, 0.45); // Far bowling crease
  // Return creases at batter's end
  [-132, 132].forEach((rcCm) => {
    const a = mapPoint(rcCm, 1.22, 0);
    const b = mapPoint(rcCm, -0.6, 0);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(a.sx, a.groundY);
    ctx.lineTo(b.sx, b.groundY);
    ctx.stroke();
  });

  // 3. Hawk-Eye Glowing Wicket-to-Wicket Tracking Carpet (Mat)
  const farL = mapPoint(-STUMP_HALF_WIDTH_CM, 10.6, 0);
  const farR = mapPoint(STUMP_HALF_WIDTH_CM, 10.6, 0);
  const nearL = mapPoint(-STUMP_HALF_WIDTH_CM, 0, 0);
  const nearR = mapPoint(STUMP_HALF_WIDTH_CM, 0, 0);

  const matGrad = ctx.createLinearGradient(0, farY, 0, nearL.groundY);
  matGrad.addColorStop(0, 'rgba(14, 165, 233, 0.14)');
  matGrad.addColorStop(1, 'rgba(56, 189, 248, 0.34)');
  ctx.beginPath();
  ctx.moveTo(farL.sx, farL.groundY);
  ctx.lineTo(farR.sx, farR.groundY);
  ctx.lineTo(nearR.sx, nearR.groundY);
  ctx.lineTo(nearL.sx, nearL.groundY);
  ctx.closePath();
  ctx.fillStyle = matGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.78)';
  ctx.lineWidth = 1.4 * s;
  ctx.stroke();

  // Middle stump guide line & meter ticks on the Hawk-Eye mat
  const farMid = mapPoint(0, 10.6, 0);
  const nearMid = mapPoint(0, 0, 0);
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.42)';
  ctx.lineWidth = 1 * s;
  ctx.beginPath();
  ctx.moveTo(farMid.sx, farMid.groundY);
  ctx.lineTo(nearMid.sx, nearMid.groundY);
  ctx.stroke();

  [2, 4, 6, 8].forEach((dm) => {
    const ml = mapPoint(-STUMP_HALF_WIDTH_CM, dm, 0);
    const mr = mapPoint(STUMP_HALF_WIDTH_CM, dm, 0);
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.28)';
    ctx.lineWidth = 1 * s;
    ctx.beginPath();
    ctx.moveTo(ml.sx, ml.groundY);
    ctx.lineTo(mr.sx, mr.groundY);
    ctx.stroke();
  });

  // OFF / LEG corner tags
  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  ctx.font = `700 ${Math.round(10 * s)}px Inter, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(lbw.handedness === 'RHB' ? 'OFF SIDE' : 'LEG SIDE', pitchX + 10 * s, nearY - 12 * s);
  ctx.textAlign = 'right';
  ctx.fillText(
    lbw.handedness === 'RHB' ? 'LEG SIDE' : 'OFF SIDE',
    pitchX + pitchW - 10 * s,
    nearY - 12 * s
  );

  // Far-end mini stumps
  ctx.strokeStyle = 'rgba(254, 243, 199, 0.55)';
  ctx.lineWidth = 1.4 * s;
  [-5, 0, 5].forEach((offCm) => {
    const base = mapPoint(offCm, 10.6, 0);
    const top = mapPoint(offCm, 10.6, STUMP_HEIGHT_CM);
    ctx.beginPath();
    ctx.moveTo(base.sx, base.sy);
    ctx.lineTo(top.sx, top.sy);
    ctx.stroke();
  });

  // Helper: Draw 3D Cylindrical Cricket Ball at mapped coordinate with ground shadow
  const draw3DBall = (
    offsetCm: number,
    distM: number,
    heightCm: number,
    tint: 'red' | 'green' | 'amber',
    alpha = 1
  ) => {
    const pt = mapPoint(offsetCm, distM, heightCm);
    const ballR = Math.max(4.5 * s, BALL_RADIUS_CM * 4.35 * pt.scale * s);

    // Ground drop shadow on pitch
    ctx.save();
    ctx.globalAlpha = 0.35 * alpha;
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.ellipse(pt.sx, pt.groundY, ballR * 1.15, ballR * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3D Sphere gradient + seam highlight
    ctx.save();
    ctx.globalAlpha = alpha;
    const g = ctx.createRadialGradient(
      pt.sx - ballR * 0.32,
      pt.sy - ballR * 0.32,
      ballR * 0.1,
      pt.sx,
      pt.sy,
      ballR
    );
    if (tint === 'green') {
      g.addColorStop(0, '#bbf7d0');
      g.addColorStop(0.4, '#22c55e');
      g.addColorStop(1, '#14532d');
    } else if (tint === 'amber') {
      g.addColorStop(0, '#fef08a');
      g.addColorStop(0.4, '#f59e0b');
      g.addColorStop(1, '#78350f');
    } else {
      g.addColorStop(0, '#fecaca');
      g.addColorStop(0.35, '#ef4444');
      g.addColorStop(1, '#7f1d1d');
    }
    ctx.shadowColor = tint === 'green' ? '#22c55e' : tint === 'amber' ? '#f59e0b' : '#ef4444';
    ctx.shadowBlur = 10 * s;
    ctx.beginPath();
    ctx.arc(pt.sx, pt.sy, ballR, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    // Cricket seam ring
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = Math.max(0.8, ballR * 0.14);
    ctx.beginPath();
    ctx.ellipse(pt.sx, pt.sy, ballR * 0.35, ballR * 0.92, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };

  // 4. Compute Smooth 3D Ball Trajectory Samples (Release -> Bounce -> Impact -> Stumps)
  const releaseOffsetCm = lbw.pitchOffsetCm * 0.45;
  const releaseDistM = 10.2;
  const releaseHeightCm = 188;

  const sampleSeg1 = (t: number) => {
    // Parabolic gravity drop onto pitch bounce
    const off = releaseOffsetCm + (lbw.pitchOffsetCm - releaseOffsetCm) * t;
    const dist = releaseDistM + (lbw.pitchDistFromStumpsM - releaseDistM) * t;
    const hCm = releaseHeightCm * (1 - t) * (1 - 0.18 * t);
    return { off, dist, hCm };
  };

  const sampleSeg2 = (t: number) => {
    // Slight rising arc + subtle seam curve after bounce to pad impact
    const off = lbw.pitchOffsetCm + (lbw.impactOffsetCm - lbw.pitchOffsetCm) * Math.pow(t, 0.92);
    const dist = lbw.pitchDistFromStumpsM + (lbw.impactDistFromStumpsM - lbw.pitchDistFromStumpsM) * t;
    const hCm = lbw.impactHeightCm * Math.sin((t * Math.PI) / 2);
    return { off, dist, hCm };
  };

  const sampleSeg3 = (t: number) => {
    // Projected trajectory from impact -> stumps plane (z = 0)
    const off = lbw.impactOffsetCm + (lbw.stumpArriveOffsetCm - lbw.impactOffsetCm) * t;
    const dist = lbw.impactDistFromStumpsM * (1 - t);
    const hCm = lbw.impactHeightCm + (lbw.stumpArriveHeightCm - lbw.impactHeightCm) * t;
    return { off, dist, hCm };
  };

  const drawVolumetricPath = (
    sampler: (t: number) => { off: number; dist: number; hCm: number },
    tMax: number,
    coreColor: string,
    glowColor: string,
    dashed = false
  ) => {
    if (tMax <= 0) return;
    const steps = 18;
    const pts: { sx: number; sy: number; r: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      const tt = (i / steps) * tMax;
      const sample = sampler(tt);
      const mp = mapPoint(sample.off, sample.dist, sample.hCm);
      pts.push({
        sx: mp.sx,
        sy: mp.sy,
        r: Math.max(3 * s, BALL_RADIUS_CM * 4.35 * mp.scale * s)
      });
    }

    // Translucent outer volumetric cone/tube
    ctx.save();
    if (dashed) ctx.setLineDash([8 * s, 5 * s]);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = pts[pts.length - 1].r * 1.65;
    ctx.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
    ctx.stroke();

    // Crisp bright center spine
    ctx.strokeStyle = coreColor;
    ctx.lineWidth = Math.max(2.2 * s, pts[pts.length - 1].r * 0.42);
    ctx.beginPath();
    pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
    ctx.stroke();
    ctx.restore();
  };

  // Segment 1: Release -> Pitch Bounce
  const t1 = Math.min(1, progress / 0.38);
  drawVolumetricPath(sampleSeg1, t1, '#fca5a5', 'rgba(239, 68, 68, 0.34)');

  if (t1 >= 1) {
    const bp = mapPoint(lbw.pitchOffsetCm, lbw.pitchDistFromStumpsM, 0);
    const bounceSafe = lbw.pitchLine === 'outside-leg';
    const bColor = bounceSafe ? '#22c55e' : '#ef4444';
    // Perspective ground impact ring on pitch
    ctx.save();
    ctx.strokeStyle = bColor;
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.ellipse(bp.sx, bp.groundY, 13 * bp.scale * s, 5.5 * bp.scale * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = bColor;
    ctx.beginPath();
    ctx.ellipse(bp.sx, bp.groundY, 6 * bp.scale * s, 2.8 * bp.scale * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Segment 2: Bounce -> Impact
  const t2 = progress > 0.38 ? Math.min(1, (progress - 0.38) / 0.3) : 0;
  if (t2 > 0) {
    drawVolumetricPath(sampleSeg2, t2, '#fca5a5', 'rgba(239, 68, 68, 0.42)');
  }

  if (t2 >= 1) {
    const ip = mapPoint(lbw.impactOffsetCm, lbw.impactDistFromStumpsM, lbw.impactHeightCm);
    const impactSafe =
      lbw.impactLine === 'outside-leg' || (lbw.impactLine === 'outside-off' && lbw.shotOffered);
    const iColor = impactSafe ? '#22c55e' : '#ef4444';

    // Subtle translucent batter pad silhouette behind impact point
    ctx.save();
    const padW = 24 * ip.scale * s;
    const padH = 74 * ip.scale * s;
    drawRoundedRect(ctx, ip.sx - padW / 2, ip.groundY - padH, padW, padH, 8 * s);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.lineWidth = 1.2 * s;
    ctx.stroke();
    ctx.restore();

    // Glowing impact marker ring
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2 * s;
    ctx.fillStyle = iColor;
    ctx.beginPath();
    ctx.arc(ip.sx, ip.sy, 7.5 * ip.scale * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 5. Realistic 3D Batter's Stumps & Zing Bails (drawn before/around final projection!)
  const projTint: 'red' | 'green' | 'amber' =
    lbw.wicketsResult === 'hitting'
      ? 'red'
      : lbw.wicketsResult === 'umpires-call'
      ? 'amber'
      : 'green';
  const zingLit = progress > 0.88 && lbw.wicketsResult !== 'missing';
  const stumpGlow = lbw.wicketsResult === 'hitting' ? '#ef4444' : '#f59e0b';

  [-STUMP_HALF_WIDTH_CM, 0, STUMP_HALF_WIDTH_CM].forEach((offCm) => {
    const base = mapPoint(offCm, 0, 0);
    const top = mapPoint(offCm, 0, STUMP_HEIGHT_CM);
    const stumpW = 6.2 * s;

    // Ground shadow cast by stump
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = stumpW;
    ctx.beginPath();
    ctx.moveTo(base.sx, base.groundY);
    ctx.lineTo(base.sx + 14 * s, base.groundY - 5 * s);
    ctx.stroke();
    ctx.restore();

    // 3D cylindrical wooden/LED stump body
    ctx.save();
    if (zingLit) {
      ctx.shadowColor = stumpGlow;
      ctx.shadowBlur = 14 * s;
    }
    const sg = ctx.createLinearGradient(base.sx - stumpW / 2, 0, base.sx + stumpW / 2, 0);
    if (zingLit) {
      sg.addColorStop(0, '#ffffff');
      sg.addColorStop(0.45, stumpGlow);
      sg.addColorStop(1, '#7f1d1d');
    } else {
      sg.addColorStop(0, '#fef9c3');
      sg.addColorStop(0.55, '#eab308');
      sg.addColorStop(1, '#854d0e');
    }
    ctx.fillStyle = sg;
    drawRoundedRect(ctx, base.sx - stumpW / 2, top.sy, stumpW, base.sy - top.sy, 2.5 * s);
    ctx.fill();
    ctx.restore();
  });

  // Sculpted 2-piece ZING Bails on top of stumps
  const sLeftTop = mapPoint(-STUMP_HALF_WIDTH_CM, 0, STUMP_HEIGHT_CM);
  const sMidTop = mapPoint(0, 0, STUMP_HEIGHT_CM);
  const sRightTop = mapPoint(STUMP_HALF_WIDTH_CM, 0, STUMP_HEIGHT_CM);
  ctx.save();
  if (zingLit) {
    ctx.shadowColor = stumpGlow;
    ctx.shadowBlur = 12 * s;
  }
  ctx.strokeStyle = zingLit ? '#fecaca' : '#fef08a';
  ctx.lineWidth = 3.8 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sLeftTop.sx, sLeftTop.sy);
  ctx.quadraticCurveTo(
    (sLeftTop.sx + sMidTop.sx) / 2,
    sLeftTop.sy - 3 * s,
    sMidTop.sx - 1 * s,
    sMidTop.sy
  );
  ctx.moveTo(sMidTop.sx + 1 * s, sMidTop.sy);
  ctx.quadraticCurveTo(
    (sMidTop.sx + sRightTop.sx) / 2,
    sRightTop.sy - 3 * s,
    sRightTop.sx,
    sRightTop.sy
  );
  ctx.stroke();
  ctx.restore();

  // Segment 3: Impact -> Projected Stump Cone + Moving/Final 3D Ball
  const t3 = progress > 0.68 ? Math.min(1, (progress - 0.68) / 0.32) : 0;
  if (t3 > 0) {
    const projGlow =
      projTint === 'red'
        ? 'rgba(239, 68, 68, 0.48)'
        : projTint === 'amber'
        ? 'rgba(245, 158, 11, 0.48)'
        : 'rgba(34, 197, 94, 0.48)';
    const projCore =
      projTint === 'red' ? '#fecaca' : projTint === 'amber' ? '#fde68a' : '#bbf7d0';
    drawVolumetricPath(sampleSeg3, t3, projCore, projGlow, true);
  }

  // Active animated 3D cricket ball along current trajectory point
  if (progress < 0.38) {
    const b = sampleSeg1(t1);
    draw3DBall(b.off, b.dist, b.hCm, 'red');
  } else if (progress < 0.68) {
    const b = sampleSeg2(t2);
    draw3DBall(b.off, b.dist, b.hCm, 'red');
  } else {
    const b = sampleSeg3(t3);
    draw3DBall(b.off, b.dist, b.hCm, projTint);
  }

  ctx.restore(); // end 3D pitch viewport clip

  // Subtle inner border on 3D pitch viewport
  ctx.save();
  drawRoundedRect(ctx, pitchX, pitchY, pitchW, pitchH, 10 * s);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 1.2 * s;
  ctx.stroke();
  ctx.restore();

  // Right: 4 Broadcast Decision Plates (Progressive Reveal synced with trajectory!)
  const rightX = pitchX + pitchW + 13 * s;
  const rightW = x + w - rightX - pitchPad;
  const boxGap = 9 * s;
  const cardTop = pitchY;
  const smallH = Math.round((pitchH - boxGap * 3 - 78 * s) / 3);

  const pitchRevealed = progress >= 0.38;
  const impactRevealed = progress >= 0.68;
  const wicketsRevealed = progress >= 0.96;

  const pitchBadgeColor =
    lbw.pitchLine === 'outside-leg'
      ? '#16a34a'
      : lbw.pitchLine === 'outside-off'
      ? '#ea580c'
      : '#dc2626';
  const impactSafe =
    lbw.impactLine === 'outside-leg' || (lbw.impactLine === 'outside-off' && lbw.shotOffered);
  const impactBadgeColor = impactSafe ? '#16a34a' : '#dc2626';
  const wicketsBadgeColor =
    lbw.wicketsResult === 'hitting'
      ? '#dc2626'
      : lbw.wicketsResult === 'umpires-call'
      ? '#d97706'
      : '#16a34a';

  const drawRow = (
    rowY: number,
    title: string,
    value: string,
    badgeColor: string,
    revealed: boolean,
    extraNote?: string
  ) => {
    drawRoundedRect(ctx, rightX, rowY, rightW, smallH, 8 * s);
    const rowGrad = ctx.createLinearGradient(rightX, rowY, rightX, rowY + smallH);
    rowGrad.addColorStop(0, 'rgba(18, 33, 72, 0.95)');
    rowGrad.addColorStop(1, 'rgba(10, 19, 44, 0.95)');
    ctx.fillStyle = rowGrad;
    ctx.fill();
    ctx.strokeStyle = revealed ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1.2 * s;
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `700 ${Math.round(11 * s)}px Inter, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, rightX + 12 * s, rowY + smallH * (extraNote && revealed ? 0.34 : 0.5));

    if (extraNote && revealed) {
      ctx.fillStyle = '#fbbf24';
      ctx.font = `600 ${Math.round(10 * s)}px Inter, sans-serif`;
      ctx.fillText(extraNote, rightX + 12 * s, rowY + smallH * 0.72, rightW * 0.42);
    }

    const pillW = Math.min(rightW * 0.53, 174 * s);
    const pillH = smallH - 12 * s;
    const pillX = rightX + rightW - pillW - 6 * s;
    const pillY = rowY + 6 * s;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 6 * s);
    ctx.fillStyle = revealed ? badgeColor : 'rgba(30, 41, 59, 0.75)';
    ctx.fill();

    ctx.fillStyle = revealed ? '#ffffff' : '#64748b';
    ctx.font = `800 ${Math.round(13 * s)}px Oswald, Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(revealed ? value : 'TRACKING...', pillX + pillW / 2, pillY + pillH / 2 + 1, pillW - 10 * s);
  };

  drawRow(
    cardTop,
    'PITCHING',
    formatZoneLabel(lbw.pitchLine),
    pitchBadgeColor,
    pitchRevealed,
    `${lbw.pitchDistFromStumpsM.toFixed(1)}m length`
  );
  drawRow(
    cardTop + smallH + boxGap,
    'IMPACT',
    formatZoneLabel(lbw.impactLine),
    impactBadgeColor,
    impactRevealed,
    lbw.batInvolved
      ? 'Bat / Edge Hit'
      : lbw.shotOffered
      ? 'Shot Offered'
      : 'No Shot Offered'
  );
  drawRow(
    cardTop + (smallH + boxGap) * 2,
    'WICKETS',
    lbw.wicketsResult === 'hitting'
      ? 'HITTING'
      : lbw.wicketsResult === 'umpires-call'
      ? "UMPIRE'S CALL"
      : 'MISSING',
    wicketsBadgeColor,
    wicketsRevealed,
    lbw.wicketsDetail
  );

  // Final Decision Stamp
  const decY = cardTop + (smallH + boxGap) * 3;
  const decH = Math.max(68 * s, pitchY + pitchH - decY);
  const isOut = lbw.finalDecision === 'OUT';
  drawRoundedRect(ctx, rightX, decY, rightW, decH, 10 * s);

  if (wicketsRevealed) {
    const dGrad = ctx.createLinearGradient(rightX, decY, rightX, decY + decH);
    dGrad.addColorStop(0, isOut ? '#ef4444' : '#22c55e');
    dGrad.addColorStop(1, isOut ? '#b91c1c' : '#15803d');
    ctx.fillStyle = dGrad;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8 * s;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(28 * s)}px Oswald, Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbw.finalDecision, rightX + rightW / 2, decY + decH * 0.42);

    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.font = `600 ${Math.round(10.5 * s)}px Inter, sans-serif`;
    ctx.fillText(lbw.reasonText, rightX + rightW / 2, decY + decH * 0.78, rightW - 18 * s);
  } else {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.45)';
    ctx.lineWidth = 1.4 * s;
    ctx.stroke();

    ctx.fillStyle = '#fdba74';
    ctx.font = `800 ${Math.round(18 * s)}px Oswald, Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ANALYZING TRAJECTORY...', rightX + rightW / 2, decY + decH * 0.5);
  }

  ctx.restore();
}
