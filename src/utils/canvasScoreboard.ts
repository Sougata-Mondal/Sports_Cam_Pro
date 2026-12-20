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

  // 1. Top-Left Tournament Pill
  if (match && match.tournamentName.trim()) {
    ctx.save();
    const superSuffix = match.superOverCount
      ? `  •  SUPER OVER${match.superOverCount > 1 ? ` ${match.superOverCount}` : ''}`
      : '';
    const stageSuffix = match.matchStage.trim() ? `  •  ${match.matchStage.toUpperCase()}` : '';
    const label = `${match.tournamentName.toUpperCase()}${stageSuffix}${superSuffix}`;
    ctx.font = `700 ${Math.round(12 * unit)}px Inter, sans-serif`;
    const tw = Math.min(canvasW * 0.45, ctx.measureText(label).width + 26 * unit);
    const tx = Math.round(28 * unit);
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
    ctx.fillText(label, tx + 13 * unit, ty + 15.5 * unit);
    ctx.restore();
  }

  // 2. Top-Right LIVE / REC Badges
  if (overlay.showLiveBadge || isRecording || isLive) {
    ctx.save();
    let badgeX = canvasW - Math.round(28 * unit);
    const badgeY = Math.round(28 * unit);

    if (isRecording) {
      const recW = Math.round(88 * unit);
      const recH = Math.round(30 * unit);
      badgeX -= recW;
      drawRoundedRect(ctx, badgeX, badgeY, recW, recH, 6 * unit);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.7)';
      ctx.lineWidth = 1.5 * unit;
      ctx.stroke();

      const blink = Math.floor(nowMs / 550) % 2 === 0;
      ctx.beginPath();
      ctx.arc(badgeX + 17 * unit, badgeY + recH / 2, 5 * unit, 0, Math.PI * 2);
      ctx.fillStyle = blink ? '#ef4444' : '#7f1d1d';
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(13 * unit)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('REC', badgeX + 29 * unit, badgeY + recH / 2 + 1);
      badgeX -= 10 * unit;
    }

    if (overlay.showLiveBadge) {
      const text = overlay.liveBadgeText.trim() || 'LIVE';
      const viewerPart =
        overlay.showViewerCount && isLive ? `  •  ${viewerCount} WATCHING` : '';
      ctx.font = `800 ${Math.round(13 * unit)}px Inter, sans-serif`;
      const textW = ctx.measureText(text + viewerPart).width;
      const liveW = Math.round(36 * unit + textW);
      const liveH = Math.round(30 * unit);
      badgeX -= liveW;

      drawRoundedRect(ctx, badgeX, badgeY, liveW, liveH, 6 * unit);
      ctx.fillStyle = isLive ? 'rgba(220, 38, 38, 0.94)' : 'rgba(15, 23, 42, 0.82)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(badgeX + 15 * unit, badgeY + liveH / 2, 4.5 * unit, 0, Math.PI * 2);
      ctx.fillStyle = isLive ? '#ffffff' : '#ef4444';
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text + viewerPart, badgeX + 25 * unit, badgeY + liveH / 2 + 1);
    }
    ctx.restore();
  }

  // 3. Watermark / Channel Logo
  if (overlay.watermarkDataUrl || overlay.watermarkText.trim()) {
    ctx.save();
    const wmImg = getCachedImage(overlay.watermarkDataUrl);
    const wx = canvasW - Math.round(28 * unit);
    const wy = Math.round(70 * unit);
    if (wmImg) {
      const maxH = Math.round(38 * unit);
      const ratio = wmImg.naturalWidth / wmImg.naturalHeight;
      const drawW = Math.min(Math.round(135 * unit), maxH * ratio);
      ctx.globalAlpha = 0.85;
      ctx.drawImage(wmImg, wx - drawW, wy, drawW, maxH);
    } else if (overlay.watermarkText.trim()) {
      ctx.globalAlpha = 0.72;
      ctx.font = `700 ${Math.round(14 * unit)}px Oswald, Inter, sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.shadowColor = 'rgba(0,0,0,0.75)';
      ctx.shadowBlur = 6;
      ctx.fillText(overlay.watermarkText.trim().toUpperCase(), wx, wy);
    }
    ctx.restore();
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

  return bounds;
}
