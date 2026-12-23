import {
  CricketMatchState,
  CricketTeam,
  OverlayConfig,
  ScoreboardTheme,
  ScoreboardVisualConfig
} from '../types/cricket';
import {
  getPlayingPlayersForTeam,
  isFirstInningsFinished
} from '../presets/cricketDefaults';

interface ThemePalette {
  bg: string;
  bgTop: string;
  bgBottom: string;
  bgSecondary: string;
  text: string;
  mutedText: string;
  accent: string;
  secondaryAccent: string;
  highlightText: string;
  border: string;
  scoreBg: string;
  isLight?: boolean;
}

const THEME_PALETTES: Record<ScoreboardTheme, ThemePalette> = {
  'broadcast-dark': {
    bg: 'rgba(6, 17, 44, 0.96)',
    bgTop: '#0d2354',
    bgBottom: '#040b1d',
    bgSecondary: 'rgba(14, 38, 88, 0.96)',
    text: '#f8fafc',
    mutedText: '#93c5fd',
    accent: '#06b6d4',
    secondaryAccent: '#3b82f6',
    highlightText: '#fde047',
    border: 'rgba(56, 189, 248, 0.58)',
    scoreBg: 'rgba(14, 165, 233, 0.16)'
  },
  'flame-chevron': {
    bg: 'rgba(16, 16, 20, 0.97)',
    bgTop: '#2d2d30',
    bgBottom: '#09090b',
    bgSecondary: 'rgba(39, 39, 42, 0.96)',
    text: '#ffffff',
    mutedText: '#fed7aa',
    accent: '#f97316',
    secondaryAccent: '#dc2626',
    highlightText: '#fdba74',
    border: 'rgba(249, 115, 22, 0.72)',
    scoreBg: 'rgba(249, 115, 22, 0.2)'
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

function drawChamferRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  c: number
) {
  const ch = Math.min(c, w / 3, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + ch, y);
  ctx.lineTo(x + w - ch, y);
  ctx.lineTo(x + w, y + ch);
  ctx.lineTo(x + w, y + h - ch);
  ctx.lineTo(x + w - ch, y + h);
  ctx.lineTo(x + ch, y + h);
  ctx.lineTo(x, y + h - ch);
  ctx.lineTo(x, y + ch);
  ctx.closePath();
}

function drawTeamBlockPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  primaryColor: string,
  unitScale: number
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.fillStyle = primaryColor;
  ctx.fillRect(x, y, w, h);

  // Sleek Broadcast shading over team color so white text always pops
  const shade = ctx.createLinearGradient(x, y, x, y + h);
  shade.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  shade.addColorStop(0.45, 'rgba(0, 0, 0, 0)');
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.34)');
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1.1 * unitScale;
  drawRoundedRect(ctx, x + 0.5, y + 0.5, w - 1, h - 1, r);
  ctx.stroke();
  ctx.restore();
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

function getBatterParts(
  match: CricketMatchState,
  team: CricketTeam,
  playerId: string,
  isStriker: boolean
): { name: string; figure: string } {
  const player = team.players.find((p) => p.id === playerId);
  if (!player) {
    return { name: isStriker ? 'Select Striker' : 'Select Non-Striker', figure: '0 (0)' };
  }
  const st = match.innings.batterStats[playerId];
  const r = st?.runs ?? 0;
  const b = st?.balls ?? 0;
  return { name: player.name, figure: `${r}${isStriker ? '*' : ''} (${b})` };
}

function formatBatterLine(match: CricketMatchState, team: CricketTeam, playerId: string, isStriker: boolean): string {
  const parts = getBatterParts(match, team, playerId, isStriker);
  return `${parts.name}  ${parts.figure}`;
}

function getBowlerParts(
  match: CricketMatchState,
  team: CricketTeam,
  playerId: string
): { name: string; figure: string; figureAlt: string } {
  const player = team.players.find((p) => p.id === playerId);
  if (!player) return { name: 'Select Bowler', figure: '0-0 (0.0)', figureAlt: '0 - 0 (0.0)' };
  const st = match.innings.bowlerStats[playerId];
  const w = st?.wickets ?? 0;
  const r = st?.runs ?? 0;
  const b = st?.balls ?? 0;
  return {
    name: player.name,
    figure: `${w}-${r} (${formatOvers(b)})`,
    figureAlt: `${r} - ${w} (${formatOvers(b)})`
  };
}

function formatBowlerLine(match: CricketMatchState, team: CricketTeam, playerId: string): string {
  const parts = getBowlerParts(match, team, playerId);
  return `${parts.name}  ${parts.figure}`;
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
      const disText = st.isOut && st.dismissalText ? ` (${st.dismissalText})` : '';
      ctx.fillText(
        `${p.name}${st.isOut ? '' : '*'}${disText}`,
        x + 36 * unit,
        ry + 19 * unit,
        halfW - 108 * unit
      );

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
  tournamentMeta?: {
    name: string;
    venue?: string;
    format?: string;
    oversPerInnings?: number;
    logoDataUrl?: string;
  } | null
): ScoreboardBounds | null {
  const unit = canvasW / 1280;
  const palette = THEME_PALETTES[visual.theme] || THEME_PALETTES['broadcast-dark'];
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
  const drawThemedHudBackdrop = (
    bx: number,
    by: number,
    bw: number,
    bh: number,
    scale: number,
    theme: typeof visual.theme
  ) => {
    if (theme === 'flame-chevron') {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.62)';
      ctx.shadowBlur = 16 * scale;
      ctx.shadowOffsetY = 5 * scale;
      const cut = Math.min(20 * scale, bh * 0.24);
      ctx.beginPath();
      ctx.moveTo(bx + cut, by);
      ctx.lineTo(bx + bw - cut, by);
      ctx.lineTo(bx + bw, by + bh * 0.5);
      ctx.lineTo(bx + bw - cut, by + bh);
      ctx.lineTo(bx + cut, by + bh);
      ctx.lineTo(bx, by + bh * 0.5);
      ctx.closePath();
      const wingGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
      wingGrad.addColorStop(0, '#363638');
      wingGrad.addColorStop(0.5, '#101014');
      wingGrad.addColorStop(1, '#040406');
      ctx.fillStyle = wingGrad;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = 'rgba(255, 115, 36, 0.55)';
      ctx.lineWidth = 1.4 * scale;
      ctx.stroke();

      // Central flame diamond flare & crisp horizontal split glow
      const cx = bx + bw / 2;
      const cy = by + bh / 2;
      const dHalfW = Math.min(bw * 0.16, 110 * scale);
      ctx.beginPath();
      ctx.moveTo(cx, by + 2 * scale);
      ctx.lineTo(cx + dHalfW, cy);
      ctx.lineTo(cx, by + bh - 2 * scale);
      ctx.lineTo(cx - dHalfW, cy);
      ctx.closePath();
      const diamondGrad = ctx.createLinearGradient(cx, by, cx, by + bh);
      diamondGrad.addColorStop(0, 'rgba(255, 128, 0, 0.42)');
      diamondGrad.addColorStop(0.5, 'rgba(220, 38, 0, 0.35)');
      diamondGrad.addColorStop(1, 'rgba(138, 3, 0, 0.42)');
      ctx.fillStyle = diamondGrad;
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 69, 0, 0.85)';
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.moveTo(bx + cut * 0.6, cy);
      ctx.lineTo(bx + bw - cut * 0.6, cy);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Royal Sapphire HUD (Default): chamfered sapphire-navy deck with crisp cyan bevel
    ctx.save();
    ctx.shadowColor = 'rgba(2, 6, 23, 0.72)';
    ctx.shadowBlur = 18 * scale;
    ctx.shadowOffsetY = 6 * scale;
    drawChamferRect(ctx, bx, by, bw, bh, 13 * scale);
    const royalGrad = ctx.createLinearGradient(bx, by, bx, by + bh);
    royalGrad.addColorStop(0, 'rgba(14, 42, 102, 0.96)');
    royalGrad.addColorStop(0.5, 'rgba(7, 19, 52, 0.98)');
    royalGrad.addColorStop(1, 'rgba(4, 10, 28, 0.98)');
    ctx.fillStyle = royalGrad;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 1.6 * scale;
    ctx.stroke();

    drawChamferRect(ctx, bx + 3 * scale, by + 3 * scale, bw - 6 * scale, bh - 6 * scale, 11 * scale);
    ctx.strokeStyle = 'rgba(147, 197, 253, 0.2)';
    ctx.lineWidth = 1 * scale;
    ctx.stroke();
    ctx.restore();
  };

  const drawFlameShieldCap = (
    side: 'left' | 'right',
    bx: number,
    by: number,
    bw: number,
    bh: number,
    scale: number,
    team?: CricketTeam | null,
    insetOuter = 0,
    fallbackLogoDataUrl?: string
  ) => {
    const isL = side === 'left';
    const shieldW = Math.round(78 * scale);
    const topY = by + (insetOuter > 0 ? 3 * scale : 0);
    const dropTipY = by + bh - 6 * scale;
    const sideDropY = topY + (bh - (topY - by)) * 0.62;

    const drawPentagon = (shiftX: number, fill: string | CanvasGradient) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      if (isL) {
        const outerX = bx + (insetOuter > 0 ? insetOuter : -4 * scale);
        ctx.moveTo(outerX + shiftX, topY);
        ctx.lineTo(bx + shieldW + shiftX, topY);
        ctx.lineTo(bx + shieldW + shiftX, sideDropY);
        ctx.lineTo((outerX + bx + shieldW) / 2 + shiftX, dropTipY);
        ctx.lineTo(outerX + shiftX, sideDropY);
      } else {
        const outerX = bx + bw - (insetOuter > 0 ? insetOuter : -4 * scale);
        ctx.moveTo(outerX - shiftX, topY);
        ctx.lineTo(bx + bw - shieldW - shiftX, topY);
        ctx.lineTo(bx + bw - shieldW - shiftX, sideDropY);
        ctx.lineTo((outerX + bx + bw - shieldW) / 2 - shiftX, dropTipY);
        ctx.lineTo(outerX - shiftX, sideDropY);
      }
      ctx.closePath();
      ctx.fill();
    };

    // Two stepped dark maroon depth shadows behind the peach shield
    drawPentagon(14 * scale, 'rgba(69, 10, 10, 0.55)');
    drawPentagon(7 * scale, 'rgba(90, 14, 10, 0.72)');

    const peachGrad = ctx.createLinearGradient(0, topY, 0, dropTipY);
    peachGrad.addColorStop(0, '#ffd49e');
    peachGrad.addColorStop(1, '#f99546');
    drawPentagon(0, peachGrad);

    // Team Logo / Badge inside Shield (or fallback tournament logo if provided)
    const badgeSz = Math.round(40 * scale);
    const centerShift = insetOuter > 0 ? insetOuter / 2 : -2 * scale;
    const badgeX = isL
      ? bx + (shieldW - badgeSz) / 2 + centerShift
      : bx + bw - (shieldW + badgeSz) / 2 - centerShift;
    const badgeY = topY + (sideDropY - topY - badgeSz) / 2 + 4 * scale;
    if (team) {
      drawTeamBadge(ctx, badgeX, badgeY, badgeSz, team);
    } else if (fallbackLogoDataUrl) {
      const logoImg = getCachedImage(fallbackLogoDataUrl);
      if (logoImg) {
        ctx.save();
        drawRoundedRect(ctx, badgeX, badgeY, badgeSz, badgeSz, 8 * scale);
        ctx.clip();
        ctx.drawImage(logoImg, badgeX, badgeY, badgeSz, badgeSz);
        ctx.restore();
      }
    }
  };

  const drawFlameTrapezoidDeck = (
    scale: number,
    leftTeam: CricketTeam | null,
    rightTeam: CricketTeam | null,
    renderContent: (metrics: {
      x: number;
      y: number;
      boxW: number;
      boxH: number;
      leftCenterX: number;
      rightCenterX: number;
      cx: number;
    }) => void
  ) => {
    const boxW = Math.round(1220 * scale);
    const boxH = Math.round(80 * scale);
    const { x, y } = resolveOrigin(visual, canvasW, canvasH, boxW, boxH, overlay.showTicker);
    bounds = { x, y, width: boxW, height: boxH };

    ctx.save();
    ctx.globalAlpha = visual.opacity;

    // 1. Outer Flame Backing (Golden-Orange -> Vivid Red-Orange -> Deep Crimson)
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 16 * scale;
    ctx.shadowOffsetY = 4 * scale;
    drawRoundedRect(ctx, x, y, boxW, boxH, 8 * scale);
    const flameGrad = ctx.createLinearGradient(0, y, 0, y + boxH);
    flameGrad.addColorStop(0, '#ff9c0a');
    flameGrad.addColorStop(0.5, '#f03200');
    flameGrad.addColorStop(1, '#850000');
    ctx.fillStyle = flameGrad;
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRect(ctx, x, y, boxW, boxH, 8 * scale);
    ctx.clip();

    // 2. Left & Right Stacked Peach Pentagon End Shields
    drawFlameShieldCap(
      'left',
      x,
      y,
      boxW,
      boxH,
      scale,
      leftTeam,
      5 * scale,
      tournamentMeta?.logoDataUrl
    );
    drawFlameShieldCap(
      'right',
      x,
      y,
      boxW,
      boxH,
      scale,
      rightTeam,
      5 * scale,
      tournamentMeta?.logoDataUrl
    );

    // 3. Left & Right Charcoal-to-Black Trapezoid Wings
    const rx = x + boxW;
    const outerTopInset = Math.round(132 * scale);
    const outerBotInset = Math.round(82 * scale);
    const innerTopInset = Math.round(408 * scale);
    const innerBotInset = Math.round(454 * scale);

    ctx.beginPath();
    ctx.moveTo(x + outerTopInset, y);
    ctx.lineTo(x + innerTopInset, y);
    ctx.lineTo(x + innerBotInset, y + boxH);
    ctx.lineTo(x + outerBotInset, y + boxH);
    ctx.closePath();
    const leftWingGrad = ctx.createLinearGradient(x + outerBotInset, 0, x + innerBotInset, 0);
    leftWingGrad.addColorStop(0, '#070709');
    leftWingGrad.addColorStop(0.45, '#1d1d21');
    leftWingGrad.addColorStop(1, '#4f4f54');
    ctx.fillStyle = leftWingGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(rx - innerTopInset, y);
    ctx.lineTo(rx - outerTopInset, y);
    ctx.lineTo(rx - outerBotInset, y + boxH);
    ctx.lineTo(rx - innerBotInset, y + boxH);
    ctx.closePath();
    const rightWingGrad = ctx.createLinearGradient(rx - innerBotInset, 0, rx - outerBotInset, 0);
    rightWingGrad.addColorStop(0, '#070709');
    rightWingGrad.addColorStop(0.45, '#1d1d21');
    rightWingGrad.addColorStop(1, '#4f4f54');
    ctx.fillStyle = rightWingGrad;
    ctx.fill();

    const leftCenterX = x + (outerTopInset + innerTopInset + innerBotInset + outerBotInset) / 4;
    const rightCenterX = rx - (outerTopInset + innerTopInset + innerBotInset + outerBotInset) / 4;
    const cx = x + boxW / 2;

    renderContent({ x, y, boxW, boxH, leftCenterX, rightCenterX, cx });

    ctx.restore();
    ctx.restore();
  };

  if (visual.showScoreboard) {
    const s = unit * visual.scale;
    const isBreakMode = !match || !batTeam || !bowlTeam || overlay.hudMode === 'break';

    const renderMatchInfoMatchupHud = (
      tA: CricketTeam,
      tB: CricketTeam,
      tournamentName: string,
      matchStage: string,
      maxOvers: number,
      venue?: string,
      tossWinnerId?: string,
      tossDecision?: 'bat' | 'bowl',
      resultText?: string
    ) => {
      const isCorner = visual.template === 'corner-bug';
      const tourParts = [
        tournamentName,
        matchStage,
        maxOvers > 0 ? `${maxOvers} OV` : '',
        venue || ''
      ]
        .filter(Boolean)
        .join('  •  ');
      const tossTeam =
        tossWinnerId === tA.id ? tA : tossWinnerId === tB.id ? tB : null;
      const bottomLine = resultText
        ? resultText.toUpperCase()
        : tossTeam
        ? `${tossTeam.name.toUpperCase()} WON THE TOSS & CHOSE TO ${(tossDecision || 'bat').toUpperCase()} FIRST`
        : 'MATCH INFORMATION  •  TOSS AWAITED';

      if (!isCorner && visual.theme === 'flame-chevron') {
        drawFlameTrapezoidDeck(s, tA, tB, ({ y, boxH, leftCenterX, rightCenterX, cx }) => {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          // Left & Right Wings: Bold White Centered Team Names
          ctx.fillStyle = '#ffffff';
          ctx.font = `800 ${Math.round(24 * s)}px Inter, sans-serif`;
          ctx.fillText(tA.name.toUpperCase(), leftCenterX, y + boxH * 0.52, 266 * s);
          ctx.fillText(tB.name.toUpperCase(), rightCenterX, y + boxH * 0.52, 266 * s);

          // Center Orange-Red Zone: Bold Black Match / Result Information
          ctx.fillStyle = '#050505';
          if (resultText) {
            const resultHeader =
              [tournamentName, matchStage].filter(Boolean).join('  •  ') ||
              venue ||
              'TOURNAMENT INFORMATION';
            ctx.font = `800 ${Math.round(24 * s)}px Oswald, Inter, sans-serif`;
            ctx.fillText(resultHeader.toUpperCase(), cx, y + boxH * 0.34, 372 * s);

            ctx.font = `800 ${Math.round(16.5 * s)}px Inter, sans-serif`;
            ctx.fillText(resultText.toUpperCase(), cx, y + boxH * 0.72, 306 * s);
            return;
          }

          ctx.font = `800 ${Math.round(12 * s)}px Inter, sans-serif`;
          ctx.fillText(tourParts.toUpperCase(), cx, y + boxH * 0.23, 372 * s);

          ctx.font = `800 ${Math.round(25 * s)}px Oswald, Inter, sans-serif`;
          ctx.fillText(
            `${tA.shortName.toUpperCase()}   VS   ${tB.shortName.toUpperCase()}`,
            cx,
            y + boxH * 0.51,
            336 * s
          );

          ctx.font = `800 ${Math.round(12 * s)}px Inter, sans-serif`;
          ctx.fillText(bottomLine, cx, y + boxH * 0.79, 304 * s);
        });
        return;
      }

      const boxW = Math.round((isCorner ? 480 : 1120) * s);
      const boxH = Math.round((isCorner ? 116 : 88) * s);
      const { x, y } = resolveOrigin(visual, canvasW, canvasH, boxW, boxH, overlay.showTicker);
      bounds = { x, y, width: boxW, height: boxH };

      ctx.save();
      ctx.globalAlpha = visual.opacity;

      drawThemedHudBackdrop(x, y, boxW, boxH, s, visual.theme);

      const sideW = Math.round((isCorner ? 130 : 304) * s);

      // Left: Team A
      drawTeamBlockPanel(ctx, x + 6 * s, y + 6 * s, sideW, boxH - 12 * s, 9 * s, tA.primaryColor, s);
      drawTeamBadge(
        ctx,
        x + 14 * s,
        y + (boxH - (isCorner ? 34 : 46) * s) / 2,
        (isCorner ? 34 : 46) * s,
        tA
      );
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round((isCorner ? 16 : 21) * s)}px Oswald, Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        (isCorner ? tA.shortName : tA.name).toUpperCase().slice(0, 16),
        x + (isCorner ? 56 : 70) * s,
        y + boxH / 2,
        sideW - (isCorner ? 62 : 78) * s
      );

      // Right: Team B
      const rx = x + boxW - sideW - 6 * s;
      drawTeamBlockPanel(ctx, rx, y + 6 * s, sideW, boxH - 12 * s, 9 * s, tB.primaryColor, s);
      drawTeamBadge(
        ctx,
        rx + sideW - (isCorner ? 42 : 54) * s,
        y + (boxH - (isCorner ? 34 : 46) * s) / 2,
        (isCorner ? 34 : 46) * s,
        tB
      );
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round((isCorner ? 16 : 21) * s)}px Oswald, Inter, sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText(
        (isCorner ? tB.shortName : tB.name).toUpperCase().slice(0, 16),
        rx + sideW - (isCorner ? 50 : 64) * s,
        y + boxH / 2,
        sideW - (isCorner ? 58 : 72) * s
      );

      // Center: Tournament Details + VS + Toss/Pre-Toss Info
      const cx = x + boxW / 2;
      const centerMaxW = Math.max(120 * s, boxW - sideW * 2 - 28 * s);
      ctx.fillStyle = palette.mutedText;
      ctx.font = `700 ${Math.round((isCorner ? 10 : 12) * s)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(tourParts.toUpperCase(), cx, y + boxH * 0.24, centerMaxW);

      ctx.fillStyle = palette.text;
      ctx.font = `800 ${Math.round((isCorner ? 17 : 22) * s)}px Oswald, Inter, sans-serif`;
      ctx.fillText(
        `${tA.shortName.toUpperCase()}   VS   ${tB.shortName.toUpperCase()}`,
        cx,
        y + boxH * 0.51,
        centerMaxW
      );

      ctx.fillStyle = palette.accent;
      ctx.font = `700 ${Math.round((isCorner ? 10 : 12) * s)}px Inter, sans-serif`;
      ctx.fillText(bottomLine, cx, y + boxH * 0.78, centerMaxW);

      ctx.restore();
    };

    if (isBreakMode) {
      if (
        overlay.previewMatchup &&
        (overlay.hudMode === 'break' || overlay.previewMatchup.resultText)
      ) {
        const pm = overlay.previewMatchup;
        renderMatchInfoMatchupHud(
          pm.teamA,
          pm.teamB,
          pm.tournamentName,
          pm.matchStage,
          pm.maxOvers,
          pm.venue,
          undefined,
          undefined,
          pm.resultText
        );
      } else {
        const isCorner = visual.template === 'corner-bug';
        const mainHeading =
          overlay.breakHeading?.trim() ||
          tournamentMeta?.name?.trim() ||
          'BAJRANG PRO CAM LIVE';
        const subHeading =
          overlay.breakSubheading?.trim() ||
          (tournamentMeta?.venue?.trim()
            ? `${tournamentMeta.venue}  •  Match Break`
            : 'Live Cricket Coverage  •  Next Match Coming Soon');

        if (!isCorner && visual.theme === 'flame-chevron') {
          const leftWingLabel = tournamentMeta?.format
            ? `${tournamentMeta.format.toUpperCase()}${
                tournamentMeta.oversPerInnings ? `  •  ${tournamentMeta.oversPerInnings} OV` : ''
              }`
            : 'CRICKET LIVE';
          const rightWingLabel = overlay.breakHeading?.trim() ? 'LIVE BROADCAST' : 'STAY TUNED';

          drawFlameTrapezoidDeck(s, null, null, ({ y, boxH, leftCenterX, rightCenterX, cx }) => {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            // Left & Right Charcoal-Black Wings: Crisp Bold White Broadcast Labels
            ctx.fillStyle = '#ffffff';
            ctx.font = `800 ${Math.round(21 * s)}px Inter, sans-serif`;
            ctx.fillText(leftWingLabel, leftCenterX, y + boxH * 0.52, 260 * s);
            ctx.fillText(rightWingLabel, rightCenterX, y + boxH * 0.52, 260 * s);

            // Center Orange-Red Inverted Trapezoid: Bold Black Event Heading & Subheading
            ctx.fillStyle = '#050505';
            ctx.font = `800 ${Math.round(26 * s)}px Oswald, Inter, sans-serif`;
            ctx.fillText(mainHeading.toUpperCase(), cx, y + boxH * 0.34, 372 * s);

            ctx.font = `800 ${Math.round(16 * s)}px Inter, sans-serif`;
            ctx.fillText(subHeading.toUpperCase(), cx, y + boxH * 0.72, 306 * s);
          });
        } else {
          const boxW = Math.round((isCorner ? 440 : 940) * s);
          const boxH = Math.round((isCorner ? 92 : 80) * s);
          const { x, y } = resolveOrigin(visual, canvasW, canvasH, boxW, boxH, overlay.showTicker);
          bounds = { x, y, width: boxW, height: boxH };

          ctx.save();
          ctx.globalAlpha = visual.opacity;

          drawThemedHudBackdrop(x, y, boxW, boxH, s, visual.theme);

          // Sleek left & right glowing wing accents
          const stripeGrad = ctx.createLinearGradient(0, y, 0, y + boxH);
          stripeGrad.addColorStop(0, visual.theme === 'flame-chevron' ? '#ff9d2e' : palette.accent);
          stripeGrad.addColorStop(1, visual.theme === 'flame-chevron' ? '#dc2626' : palette.secondaryAccent);
          ctx.fillStyle = stripeGrad;
          drawChamferRect(ctx, x + 10 * s, y + 10 * s, 6 * s, boxH - 20 * s, 2 * s);
          ctx.fill();
          drawChamferRect(ctx, x + boxW - 16 * s, y + 10 * s, 6 * s, boxH - 20 * s, 2 * s);
          ctx.fill();

          ctx.fillStyle = palette.text;
          ctx.font = `800 ${Math.round((isCorner ? 20 : 28) * s)}px Oswald, Inter, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(mainHeading.toUpperCase(), x + boxW / 2, y + boxH * 0.38, boxW - 44 * s);

          ctx.fillStyle = palette.highlightText;
          ctx.font = `700 ${Math.round((isCorner ? 12 : 14) * s)}px Inter, sans-serif`;
          ctx.fillText(subHeading, x + boxW / 2, y + boxH * 0.72, boxW - 44 * s);

          ctx.restore();
        }
      }
    } else if (match.phase === 'pre-match' && teamA && teamB) {
      renderMatchInfoMatchupHud(
        teamA,
        teamB,
        match.tournamentName,
        match.matchStage,
        match.maxOvers,
        match.venue,
        match.tossWinnerId,
        match.tossDecision
      );
    } else if (
      match.resultMessage &&
      teamA &&
      teamB &&
      visual.theme === 'flame-chevron' &&
      visual.template !== 'corner-bug'
    ) {
      renderMatchInfoMatchupHud(
        teamA,
        teamB,
        match.tournamentName,
        match.matchStage,
        match.maxOvers,
        match.venue,
        match.tossWinnerId,
        match.tossDecision,
        match.resultMessage
      );
    } else if (isFirstInningsFinished(match) && teamA && teamB) {
      const isCorner = visual.template === 'corner-bug';
      const targetRuns = match.innings.runs + 1;

      if (!isCorner && visual.theme === 'flame-chevron') {
        drawFlameTrapezoidDeck(s, batTeam, bowlTeam, ({ y, boxH, leftCenterX, rightCenterX, cx }) => {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          // Left Wing: 1st Innings Batting Team & Final Score
          ctx.fillStyle = '#ffffff';
          ctx.font = `800 ${Math.round(23 * s)}px Inter, sans-serif`;
          ctx.fillText(batTeam.name.toUpperCase(), leftCenterX, y + boxH * 0.34, 256 * s);
          ctx.font = `800 ${Math.round(21 * s)}px Inter, sans-serif`;
          ctx.fillText(
            `${match.innings.runs} - ${match.innings.wickets}   (${formatOvers(match.innings.legalBalls)}) OVER`,
            leftCenterX,
            y + boxH * 0.72,
            306 * s
          );

          // Center Zone: Bold Black INNINGS BREAK + Target Equation
          ctx.fillStyle = '#050505';
          ctx.font = `800 ${Math.round(31 * s)}px Oswald, Inter, sans-serif`;
          const breakTitle = match.superOverCount
            ? `${match.superOverCount > 1 ? `SUPER OVER ${match.superOverCount} • ` : 'SUPER OVER • '}INNINGS BREAK`
            : 'INNINGS BREAK';
          ctx.fillText(breakTitle, cx, y + boxH * 0.33, 372 * s);

          const needLine = `${bowlTeam.name.toUpperCase()} NEED ${targetRuns} ${
            targetRuns === 1 ? 'RUN' : 'RUNS'
          }${match.maxOvers > 0 ? ` IN ${match.maxOvers * 6} BALLS` : ''} TO WIN`;
          ctx.font = `800 ${Math.round(15.5 * s)}px Inter, sans-serif`;
          ctx.fillText(needLine, cx, y + boxH * 0.73, 304 * s);

          // Right Wing: Chasing Team & Target
          ctx.fillStyle = '#ffffff';
          ctx.font = `800 ${Math.round(23 * s)}px Inter, sans-serif`;
          ctx.fillText(bowlTeam.name.toUpperCase(), rightCenterX, y + boxH * 0.34, 256 * s);
          ctx.font = `800 ${Math.round(21 * s)}px Inter, sans-serif`;
          ctx.fillText(`TARGET  ${targetRuns}`, rightCenterX, y + boxH * 0.72, 290 * s);
        });
      } else {
        const boxW = Math.round((isCorner ? 480 : 1120) * s);
        const boxH = Math.round((isCorner ? 116 : 88) * s);
        const { x, y } = resolveOrigin(visual, canvasW, canvasH, boxW, boxH, overlay.showTicker);
        bounds = { x, y, width: boxW, height: boxH };

        ctx.save();
        ctx.globalAlpha = visual.opacity;

        drawThemedHudBackdrop(x, y, boxW, boxH, s, visual.theme);

        const sideW = Math.round((isCorner ? 130 : 284) * s);

        // Left: 1st Innings Batting Team & Final Score
        drawTeamBlockPanel(ctx, x + 6 * s, y + 6 * s, sideW, boxH - 12 * s, 9 * s, batTeam.primaryColor, s);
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
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.font = `600 ${Math.round((isCorner ? 11 : 12) * s)}px "JetBrains Mono", monospace`;
        ctx.fillText(
          `${formatOvers(match.innings.legalBalls)}/${match.maxOvers} OV`,
          x + (isCorner ? 54 : 66) * s,
          y + boxH * 0.68
        );

        // Right: Chasing Team & Target
        const rx = x + boxW - sideW - 6 * s;
        drawTeamBlockPanel(ctx, rx, y + 6 * s, sideW, boxH - 12 * s, 9 * s, bowlTeam.primaryColor, s);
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
        ctx.fillText(tourParts.toUpperCase(), cx, y + boxH * 0.24, centerMaxW);

        ctx.fillStyle = palette.text;
        ctx.font = `800 ${Math.round((isCorner ? 16 : 21) * s)}px Oswald, Inter, sans-serif`;
        ctx.fillText(
          `${match.superOverCount ? 'SUPER OVER  •  ' : ''}INNINGS BREAK`,
          cx,
          y + boxH * 0.51,
          centerMaxW
        );

        const needLine = `${bowlTeam.name.toUpperCase()} NEED ${targetRuns} ${
          targetRuns === 1 ? 'RUN' : 'RUNS'
        }${match.maxOvers > 0 ? ` IN ${match.maxOvers * 6} BALLS` : ''} TO WIN`;
        ctx.fillStyle = palette.accent;
        ctx.font = `700 ${Math.round((isCorner ? 10 : 13) * s)}px Inter, sans-serif`;
        ctx.fillText(needLine, cx, y + boxH * 0.78, centerMaxW);

        ctx.restore();
      }
    } else {
      const oversFloat = match.innings.legalBalls / 6;
      const crr = oversFloat > 0 ? (match.innings.runs / oversFloat).toFixed(2) : '0.00';
      const ballsLeft = Math.max(0, match.maxOvers * 6 - match.innings.legalBalls);
      const runsNeed = Math.max(0, match.targetRuns - match.innings.runs);

      const strikerParts = getBatterParts(match, batTeam, match.innings.strikerId, true);
      const nonStrikerParts = getBatterParts(match, batTeam, match.innings.nonStrikerId, false);
      const bowlerParts = getBowlerParts(match, bowlTeam, match.innings.bowlerId);
      const strikerLine = formatBatterLine(match, batTeam, match.innings.strikerId, true);
      const nonStrikerLine = formatBatterLine(match, batTeam, match.innings.nonStrikerId, false);
      const bowlerLine = formatBowlerLine(match, bowlTeam, match.innings.bowlerId);
      const balls = match.innings.recentBalls.slice(-6);

      ctx.save();
      ctx.globalAlpha = visual.opacity;

    if ((visual.template === 'tv-strip' || visual.template === 'top-bar') && visual.theme === 'flame-chevron') {
      // EXACT Flame Chevron HUD (matched pixel-for-pixel to user's reference image)
      const boxW = Math.round(1220 * s);
      const boxH = Math.round(80 * s);
      const { x, y } = resolveOrigin(visual, canvasW, canvasH, boxW, boxH, overlay.showTicker);
      bounds = { x, y: y - 16 * s, width: boxW, height: boxH + 16 * s };

      const wingH = boxH;
      const midY = y + wingH / 2;
      const centerX = x + boxW / 2;

      // Proportions matching reference image:
      const wingOuterX = Math.round(62 * s); // ~5.1%
      const wingOuterNotch = Math.round(54 * s); // inward '>' tip reaches ~9.5%
      const diaOuterTip = Math.round(182 * s); // center orange '<' and '>' tips at ~35%/65%
      const diaInnerEdge = Math.round(156 * s); // top/bottom diamond edge at ~37.2%/62.8%

      // 1. Full Outer Flame Backing Bar (Orange -> Red -> Dark Crimson) with rounded outer ends
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 16 * s;
      ctx.shadowOffsetY = 4 * s;
      drawRoundedRect(ctx, x, y, boxW, wingH, 10 * s);
      const baseFlame = ctx.createLinearGradient(0, y, 0, y + wingH);
      baseFlame.addColorStop(0, '#ff8e1a');
      baseFlame.addColorStop(0.45, '#ef2300');
      baseFlame.addColorStop(1, '#6e0000');
      ctx.fillStyle = baseFlame;
      ctx.fill();
      ctx.restore();

      // Clip everything inside outer rounded flame ribbon (except protruding top pill)
      ctx.save();
      drawRoundedRect(ctx, x, y, boxW, wingH, 10 * s);
      ctx.clip();

      // 2. Left & Right Stacked Pentagon End Shields (Warm Peach over 2 Dark Crimson Shadows)
      drawFlameShieldCap('left', x, y, boxW, wingH, s, batTeam);
      drawFlameShieldCap('right', x, y, boxW, wingH, s, bowlTeam);

      // 3. Bright Radial-Style Orange-Red Center Diamond Backing
      const diaGrad = ctx.createLinearGradient(centerX - diaOuterTip, y, centerX + diaOuterTip, y + wingH);
      diaGrad.addColorStop(0, '#ff6e00');
      diaGrad.addColorStop(0.5, '#ff3300');
      diaGrad.addColorStop(1, '#8b0000');
      ctx.fillStyle = diaGrad;
      ctx.beginPath();
      ctx.moveTo(centerX - diaOuterTip, midY);
      ctx.lineTo(centerX - diaInnerEdge, y);
      ctx.lineTo(centerX + diaInnerEdge, y);
      ctx.lineTo(centerX + diaOuterTip, midY);
      ctx.lineTo(centerX + diaInnerEdge, y + wingH);
      ctx.lineTo(centerX - diaInnerEdge, y + wingH);
      ctx.closePath();
      ctx.fill();

      // 4. Left & Right Dark Charcoal-to-Black Pinched Wings (>) Left (<) Right
      const drawPinchedWing = (side: 'left' | 'right') => {
        const isL = side === 'left';
        ctx.save();
        ctx.beginPath();
        if (isL) {
          const lx = x + wingOuterX;
          const rxTop = centerX - diaInnerEdge;
          const rxMid = centerX - diaOuterTip;
          ctx.moveTo(lx, y);
          ctx.lineTo(rxTop, y);
          ctx.lineTo(rxMid, midY);
          ctx.lineTo(rxTop, y + wingH);
          ctx.lineTo(lx, y + wingH);
          ctx.lineTo(lx + wingOuterNotch, midY);
        } else {
          const lxTop = centerX + diaInnerEdge;
          const lxMid = centerX + diaOuterTip;
          const rx = x + boxW - wingOuterX;
          ctx.moveTo(lxTop, y);
          ctx.lineTo(rx, y);
          ctx.lineTo(rx - wingOuterNotch, midY);
          ctx.lineTo(rx, y + wingH);
          ctx.lineTo(lxTop, y + wingH);
          ctx.lineTo(lxMid, midY);
        }
        ctx.closePath();

        // Horizontal black-to-grey sheen (black near outer wing tip, lighter slate toward center)
        const hGrad = isL
          ? ctx.createLinearGradient(x + wingOuterX, 0, centerX - diaInnerEdge, 0)
          : ctx.createLinearGradient(centerX + diaInnerEdge, 0, x + boxW - wingOuterX, 0);
        if (isL) {
          hGrad.addColorStop(0, '#040406');
          hGrad.addColorStop(0.55, '#1d1d20');
          hGrad.addColorStop(1, '#3e3e42');
        } else {
          hGrad.addColorStop(0, '#3e3e42');
          hGrad.addColorStop(0.45, '#1d1d20');
          hGrad.addColorStop(1, '#040406');
        }
        ctx.fillStyle = hGrad;
        ctx.fill();
        ctx.clip();

        // Subtle darker bottom row shading to match image's 2-row contrast
        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        ctx.fillRect(x, midY, boxW, wingH / 2);

        // Crisp glowing red-orange horizontal divider line between rows
        ctx.fillStyle = '#ff2a00';
        ctx.fillRect(x, midY - 1.5 * s, boxW, 3 * s);
        ctx.restore();
      };

      drawPinchedWing('left');
      drawPinchedWing('right');
      ctx.restore(); // end outer ribbon clip so top pill can protrude cleanly!

      // 5. Left Wing Text: Striker & Non-Striker (Name Left, Score Right)
      const lwLeft = x + wingOuterX + wingOuterNotch + 16 * s;
      const lwRight = centerX - diaOuterTip - 18 * s;
      ctx.textBaseline = 'middle';

      // Striker Row (Top)
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(16 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(
        strikerParts.name.toUpperCase(),
        lwLeft,
        y + wingH * 0.26,
        Math.max(80 * s, lwRight - lwLeft - 78 * s)
      );
      ctx.textAlign = 'right';
      ctx.font = `800 ${Math.round(16 * s)}px "JetBrains Mono", Inter, sans-serif`;
      ctx.fillText(strikerParts.figure, lwRight, y + wingH * 0.26);

      // Non-Striker Row (Bottom)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.font = `800 ${Math.round(16 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(
        nonStrikerParts.name.toUpperCase(),
        lwLeft,
        y + wingH * 0.75,
        Math.max(80 * s, lwRight - lwLeft - 78 * s)
      );
      ctx.textAlign = 'right';
      ctx.font = `800 ${Math.round(16 * s)}px "JetBrains Mono", Inter, sans-serif`;
      ctx.fillText(nonStrikerParts.figure, lwRight, y + wingH * 0.75);

      // 6. Right Wing Text: Bowler (Top) & THIS OVER (Bottom)
      const rwLeft = centerX + diaOuterTip + 18 * s;
      const rwRight = x + boxW - wingOuterX - wingOuterNotch - 14 * s;

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(16 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(
        bowlerParts.name.toUpperCase(),
        rwLeft,
        y + wingH * 0.26,
        Math.max(70 * s, rwRight - rwLeft - 115 * s)
      );
      ctx.textAlign = 'right';
      ctx.font = `800 ${Math.round(16 * s)}px "JetBrains Mono", Inter, sans-serif`;
      ctx.fillText(bowlerParts.figureAlt, rwRight, y + wingH * 0.26);

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(15 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText('THIS OVER', rwLeft, y + wingH * 0.75);

      const ballGap = 27 * s;
      const ballsStart = rwRight - Math.max(0, balls.length) * ballGap + 4 * s;
      balls.forEach((b, idx) => {
        const bx = ballsStart + idx * ballGap + 11 * s;
        const by = y + wingH * 0.75;
        const up = b.toUpperCase();
        const isW = up === 'W';
        const isBoundary = b === '4' || b === '6';
        const isExtra = up.startsWith('WD') || up.startsWith('NB') || up.startsWith('B');

        ctx.beginPath();
        ctx.arc(bx, by, 11.5 * s, 0, Math.PI * 2);
        ctx.fillStyle = isW
          ? '#dc2626'
          : isBoundary
          ? '#16a34a'
          : isExtra
          ? '#ea580c'
          : 'rgba(255, 255, 255, 0.14)';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${Math.round((b.length >= 4 ? 8 : 11) * s)}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(b, bx, by + 0.5, 20 * s);
      });

      // 7. Bottom Center Pill ("Match Info....") — spans bottom half of center diamond
      const botPillW = Math.round(366 * s);
      const botPillH = Math.round(42 * s);
      const botPillX = centerX - botPillW / 2;
      const botPillY = y + wingH - botPillH - 1 * s;

      ctx.save();
      drawRoundedRect(ctx, botPillX, botPillY, botPillW, botPillH, botPillH / 2);
      const botGrad = ctx.createLinearGradient(botPillX, botPillY, botPillX + botPillW, botPillY);
      botGrad.addColorStop(0, '#ff8a00');
      botGrad.addColorStop(0.55, '#dc1500');
      botGrad.addColorStop(1, '#750000');
      ctx.fillStyle = botGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(254, 215, 170, 0.35)';
      ctx.lineWidth = 1.2 * s;
      ctx.stroke();

      const infoText = match.resultMessage
        ? match.resultMessage
        : match.targetRuns > 0
        ? `Need ${runsNeed} off ${ballsLeft}b (T:${match.targetRuns})`
        : `${batTeam.shortName.toUpperCase()} vs ${bowlTeam.shortName.toUpperCase()} • CRR ${crr}`;
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(17 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(infoText, centerX, botPillY + botPillH / 2 + 1, botPillW - 28 * s);
      ctx.restore();

      // 8. Top Center Protruding Split Pill ([ 25 - 2 | 2.3 over ]) overlapping top of Match Info!
      const topPillW = Math.round(340 * s);
      const topPillH = Math.round(41 * s);
      const topPillX = centerX - topPillW / 2 + 4 * s;
      const topPillY = y - 15 * s;

      // Outer Warm Peach Apricot Pill ("2.3 over")
      ctx.save();
      ctx.shadowColor = 'rgba(40, 0, 0, 0.55)';
      ctx.shadowBlur = 10 * s;
      ctx.shadowOffsetY = 3 * s;
      drawRoundedRect(ctx, topPillX + 4 * s, topPillY + 1 * s, topPillW - 4 * s, topPillH - 2 * s, (topPillH - 2 * s) / 2);
      const peachGrad = ctx.createLinearGradient(0, topPillY, 0, topPillY + topPillH);
      peachGrad.addColorStop(0, '#ffd7a3');
      peachGrad.addColorStop(1, '#fcbd77');
      ctx.fillStyle = peachGrad;
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRect(ctx, topPillX + 4 * s, topPillY + 1 * s, topPillW - 4 * s, topPillH - 2 * s, (topPillH - 2 * s) / 2);
      ctx.strokeStyle = 'rgba(120, 42, 12, 0.85)';
      ctx.lineWidth = 1.6 * s;
      ctx.stroke();

      // Left Overlapping Orange-Red Pill ("25 - 2") with crimson shadow
      const scorePillW = Math.round(186 * s);
      ctx.save();
      ctx.shadowColor = 'rgba(60, 0, 0, 0.55)';
      ctx.shadowBlur = 8 * s;
      ctx.shadowOffsetX = 3 * s;
      ctx.shadowOffsetY = 2 * s;
      drawRoundedRect(ctx, topPillX, topPillY, scorePillW, topPillH, topPillH / 2);
      const scGrad = ctx.createLinearGradient(0, topPillY, 0, topPillY + topPillH);
      scGrad.addColorStop(0, '#ff8600');
      scGrad.addColorStop(0.5, '#ee1a00');
      scGrad.addColorStop(1, '#850000');
      ctx.fillStyle = scGrad;
      ctx.fill();
      ctx.restore();

      drawRoundedRect(ctx, topPillX, topPillY, scorePillW, topPillH, topPillH / 2);
      ctx.strokeStyle = 'rgba(255, 210, 150, 0.55)';
      ctx.lineWidth = 1.2 * s;
      ctx.stroke();

      // Score text ("25 - 2")
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(28 * s)}px Inter, "JetBrains Mono", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(
        `${match.innings.runs} - ${match.innings.wickets}`,
        topPillX + scorePillW / 2,
        topPillY + topPillH / 2 + 1,
        scorePillW - 18 * s
      );

      // Overs text ("2.3 over")
      ctx.fillStyle = '#09090b';
      ctx.font = `800 ${Math.round(20 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(
        `${formatOvers(match.innings.legalBalls)} over`,
        topPillX + scorePillW + (topPillW - scorePillW) / 2 - 2 * s,
        topPillY + topPillH / 2 + 1,
        topPillW - scorePillW - 16 * s
      );
      ctx.restore();
    } else if (visual.template === 'tv-strip' || visual.template === 'top-bar') {
      // NEW Stylish Royal Sapphire Angled Bevel HUD (Default — distinct shape, color, and geometry)
      const boxW = Math.round(1160 * s);
      const boxH = Math.round(78 * s);
      const { x, y } = resolveOrigin(visual, canvasW, canvasH, boxW, boxH, overlay.showTicker);
      bounds = { x, y: y - 22 * s, width: boxW, height: boxH + 22 * s };

      // 1. Floating Top Micro-Ribbon (Angled Trapezoid Tag above HUD)
      const ribW = Math.round(460 * s);
      const ribH = Math.round(24 * s);
      const ribX = x + Math.round(310 * s);
      const ribY = y - ribH + 2 * s;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ribX + 14 * s, ribY);
      ctx.lineTo(ribX + ribW - 14 * s, ribY);
      ctx.lineTo(ribX + ribW, ribY + ribH);
      ctx.lineTo(ribX, ribY + ribH);
      ctx.closePath();
      const ribGrad = ctx.createLinearGradient(ribX, ribY, ribX + ribW, ribY);
      ribGrad.addColorStop(0, '#0284c7');
      ribGrad.addColorStop(0.5, '#1d4ed8');
      ribGrad.addColorStop(1, '#0284c7');
      ctx.fillStyle = ribGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
      ctx.lineWidth = 1.2 * s;
      ctx.stroke();

      const ribLabel = [
        `${batTeam.shortName.toUpperCase()} VS ${bowlTeam.shortName.toUpperCase()}`,
        match.matchStage ? match.matchStage.toUpperCase() : '',
        `CRR ${crr}`
      ]
        .filter(Boolean)
        .join('   •   ');
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(11 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ribLabel, ribX + ribW / 2, ribY + ribH / 2 + 0.5, ribW - 36 * s);
      ctx.restore();

      // 2. Main Chamfered Bevel Broadcast Frame (45° angled architectural corners)
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
      ctx.shadowBlur = 20 * s;
      ctx.shadowOffsetY = 5 * s;
      drawChamferRect(ctx, x, y, boxW, boxH, 14 * s);
      const mainGrad = ctx.createLinearGradient(x, y, x, y + boxH);
      mainGrad.addColorStop(0, '#0e2459');
      mainGrad.addColorStop(0.5, '#071436');
      mainGrad.addColorStop(1, '#030918');
      ctx.fillStyle = mainGrad;
      ctx.fill();
      ctx.restore();

      // Top cyan-silver rim + beveled border
      ctx.save();
      drawChamferRect(ctx, x, y, boxW, boxH, 14 * s);
      ctx.clip();
      const topTrim = ctx.createLinearGradient(x, y, x + boxW, y);
      topTrim.addColorStop(0, '#38bdf8');
      topTrim.addColorStop(0.5, '#e2e8f0');
      topTrim.addColorStop(1, '#06b6d4');
      ctx.fillStyle = topTrim;
      ctx.fillRect(x, y, boxW, 3 * s);
      ctx.restore();

      ctx.save();
      drawChamferRect(ctx, x, y, boxW, boxH, 14 * s);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.62)';
      ctx.lineWidth = 1.6 * s;
      ctx.stroke();
      ctx.restore();

      // 3. Left Skewed Diagonal Team Score Shield
      const scoreBlockW = Math.round(298 * s);
      const skew = Math.round(18 * s);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x + 14 * s, y + 4 * s);
      ctx.lineTo(x + scoreBlockW + skew, y + 4 * s);
      ctx.lineTo(x + scoreBlockW - skew, y + boxH - 4 * s);
      ctx.lineTo(x + 14 * s, y + boxH - 4 * s);
      ctx.lineTo(x + 4 * s, y + boxH - 14 * s);
      ctx.lineTo(x + 4 * s, y + 14 * s);
      ctx.closePath();
      const teamGrad = ctx.createLinearGradient(x, y, x, y + boxH);
      teamGrad.addColorStop(0, batTeam.primaryColor);
      teamGrad.addColorStop(1, '#09152e');
      ctx.fillStyle = teamGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
      ctx.lineWidth = 1.2 * s;
      ctx.stroke();
      ctx.restore();

      drawTeamBadge(ctx, x + 16 * s, y + 15 * s, 48 * s, batTeam);

      ctx.fillStyle = '#e0f2fe';
      ctx.font = `800 ${Math.round(13 * s)}px Oswald, Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(batTeam.name.toUpperCase().slice(0, 14), x + 74 * s, y + 22 * s, 145 * s);

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${Math.round(30 * s)}px "JetBrains Mono", monospace`;
      ctx.fillText(`${match.innings.runs}/${match.innings.wickets}`, x + 74 * s, y + 53 * s);

      ctx.fillStyle = '#38bdf8';
      ctx.font = `700 ${Math.round(14 * s)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(`${formatOvers(match.innings.legalBalls)}/${match.maxOvers}`, x + scoreBlockW - 18 * s, y + 54 * s);

      // 4. Middle-Left: Two Sleek Beveled Batter Sub-Plates
      const batX = x + scoreBlockW + 18 * s;
      const batW = 264 * s;
      const rowH = 29 * s;

      // Striker Sub-plate
      drawChamferRect(ctx, batX, y + 8 * s, batW, rowH, 6 * s);
      ctx.fillStyle = 'rgba(6, 182, 212, 0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1 * s;
      ctx.stroke();
      // Left glowing cyan accent bar
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(batX + 4 * s, y + 12 * s, 3.5 * s, rowH - 8 * s);

      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(14 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(strikerParts.name, batX + 14 * s, y + 8 * s + rowH / 2, batW - 86 * s);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#7dd3fc';
      ctx.font = `700 ${Math.round(13 * s)}px "JetBrains Mono", monospace`;
      ctx.fillText(strikerParts.figure, batX + batW - 10 * s, y + 8 * s + rowH / 2);

      // Non-Striker Sub-plate
      drawChamferRect(ctx, batX, y + 41 * s, batW, rowH, 6 * s);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.fill();

      ctx.fillStyle = '#cbd5e1';
      ctx.font = `600 ${Math.round(14 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(nonStrikerParts.name, batX + 14 * s, y + 41 * s + rowH / 2, batW - 86 * s);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#94a3b8';
      ctx.font = `600 ${Math.round(13 * s)}px "JetBrains Mono", monospace`;
      ctx.fillText(nonStrikerParts.figure, batX + batW - 10 * s, y + 41 * s + rowH / 2);

      // 5. Middle-Right: Bowler & Target Telemetry
      const rightEdge = x + boxW - 16 * s;
      const startBallX = rightEdge - Math.max(1, balls.length) * 32 * s;
      const bowlX = batX + batW + 18 * s;

      drawTeamBadge(ctx, bowlX, y + 12 * s, 24 * s, bowlTeam);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(14 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(bowlerParts.name, bowlX + 32 * s, y + 24 * s, Math.max(90 * s, startBallX - bowlX - 115 * s));
      ctx.textAlign = 'right';
      ctx.fillStyle = '#bae6fd';
      ctx.font = `700 ${Math.round(13 * s)}px "JetBrains Mono", monospace`;
      ctx.fillText(bowlerParts.figure, Math.max(bowlX + 150 * s, startBallX - 14 * s), y + 24 * s);

      ctx.fillStyle = match.resultMessage
        ? match.resultWinnerId
          ? '#4ade80'
          : '#fbbf24'
        : match.targetRuns > 0
        ? '#fde047'
        : '#38bdf8';
      ctx.font = `700 ${Math.round(12.5 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      const resultStagePrefix = match.matchStage.trim()
        ? `${match.matchStage.toUpperCase()}  •  `
        : '';
      const statusLine = match.resultMessage
        ? `${resultStagePrefix}${match.resultMessage.toUpperCase()}`
        : match.targetRuns > 0
        ? `NEED ${runsNeed} RUNS FROM ${ballsLeft} BALLS (TARGET ${match.targetRuns})`
        : `${match.matchStatusText}  •  EXTRAS ${match.innings.extras.wides + match.innings.extras.noBalls + match.innings.extras.byes}`;
      ctx.fillText(statusLine, bowlX, y + 56 * s, Math.max(120 * s, startBallX - bowlX - 16 * s));

      // 6. Far-Right: Chamfered Octagonal/Square Ball Tracker Tiles
      ctx.fillStyle = '#93c5fd';
      ctx.font = `700 ${Math.round(10 * s)}px Inter, sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText('THIS OVER', rightEdge, y + 17 * s);
      balls.forEach((b, idx) => {
        const bx = startBallX + idx * 32 * s;
        const by = y + 32 * s;
        const up = b.toUpperCase();
        const isW = up === 'W';
        const isBoundary = b === '4' || b === '6';
        const isExtra = up.startsWith('WD') || up.startsWith('NB') || up.startsWith('B');

        drawChamferRect(ctx, bx + 1 * s, by, 27 * s, 27 * s, 6 * s);
        ctx.fillStyle = isW
          ? '#dc2626'
          : isBoundary
          ? '#10b981'
          : isExtra
          ? '#f59e0b'
          : 'rgba(14, 165, 233, 0.22)';
        ctx.fill();
        ctx.strokeStyle =
          isW || isBoundary || isExtra ? 'rgba(255,255,255,0.4)' : 'rgba(56, 189, 248, 0.5)';
        ctx.lineWidth = 1 * s;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        const ballFontPx =
          b.length >= 5
            ? Math.round(7.5 * s)
            : b.length === 4
            ? Math.round(8.5 * s)
            : b.length === 3
            ? Math.round(9.5 * s)
            : Math.round(11.5 * s);
        ctx.font = `700 ${ballFontPx}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b, bx + 14.5 * s, by + 14 * s, 24 * s);
      });
    } else if (visual.template === 'corner-bug') {
      const boxW = Math.round(420 * s);
      const boxH = Math.round(116 * s);
      const { x, y } = resolveOrigin(visual, canvasW, canvasH, boxW, boxH, overlay.showTicker);
      bounds = { x, y, width: boxW, height: boxH };

      drawThemedHudBackdrop(x, y, boxW, boxH, s, visual.theme);

      // Top team capsule
      drawTeamBlockPanel(
        ctx,
        x + 6 * s,
        y + 7 * s,
        boxW - 12 * s,
        46 * s,
        8 * s,
        batTeam.primaryColor,
        s
      );
      drawTeamBadge(ctx, x + 14 * s, y + 13 * s, 34 * s, batTeam);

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
      ctx.font = `700 ${Math.round(13 * s)}px Inter, sans-serif`;
      ctx.fillText(strikerLine, x + 14 * s, y + 73 * s, boxW * 0.48);
      ctx.fillStyle = palette.mutedText;
      ctx.font = `600 ${Math.round(13 * s)}px Inter, sans-serif`;
      ctx.fillText(nonStrikerLine, x + 14 * s, y + 96 * s, boxW * 0.48);

      ctx.textAlign = 'right';
      ctx.fillStyle = palette.accent;
      ctx.font = `600 ${Math.round(12 * s)}px Inter, sans-serif`;
      ctx.fillText(bowlerLine, x + boxW - 14 * s, y + 73 * s, boxW * 0.44);
      ctx.fillStyle = match.resultMessage
        ? match.resultWinnerId
          ? '#4ade80'
          : '#fbbf24'
        : match.targetRuns > 0
        ? palette.highlightText
        : palette.mutedText;
      ctx.fillText(
        match.resultMessage
          ? `${match.matchStage ? `${match.matchStage} • ` : ''}${match.resultMessage}`
          : match.targetRuns > 0
          ? `Need ${runsNeed} off ${ballsLeft}b`
          : `vs ${bowlTeam.shortName}`,
        x + boxW - 14 * s,
        y + 96 * s,
        boxW * 0.48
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

  return bounds;
}

