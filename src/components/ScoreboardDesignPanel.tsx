import React from 'react';
import { Eye, EyeOff, Layout, Palette } from 'lucide-react';
import {
  ScoreboardPosition,
  ScoreboardVisualConfig
} from '../types/cricket';
import { HUD_TEMPLATE_OPTIONS, HUD_THEME_OPTIONS } from '../presets/cricketDefaults';

interface ScoreboardDesignPanelProps {
  visual: ScoreboardVisualConfig;
  onChange: React.Dispatch<React.SetStateAction<ScoreboardVisualConfig>>;
}

const POSITIONS: { id: ScoreboardPosition; label: string }[] = [
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-center', label: 'Top Center' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-center', label: 'Bottom Center' },
  { id: 'bottom-right', label: 'Bottom Right' },
  { id: 'custom', label: 'Custom (Drag)' }
];

export const ScoreboardDesignPanel: React.FC<ScoreboardDesignPanelProps> = ({
  visual,
  onChange
}) => {
  return (
    <div className="panel-stack">
      <div className="card">
        <div className="card-header">
          <span><Layout size={14} /> Scoreboard Visibility</span>
          <button
            className={`btn btn-xs ${visual.showScoreboard ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => onChange((p) => ({ ...p, showScoreboard: !p.showScoreboard }))}
          >
            {visual.showScoreboard ? <Eye size={13} /> : <EyeOff size={13} />}
            {visual.showScoreboard ? 'Visible' : 'Hidden'}
          </button>
        </div>
        <p className="muted-note">
          Tournament HUD Theme selected here or in <strong>Teams / Tournament Setup</strong> applies across all matches of the active tournament.
        </p>
      </div>

      <div className="card">
        <div className="card-header">
          <span><Palette size={14} /> Template & Style</span>
        </div>

        <div className="field">
          <span>Cricket Scoreboard Layout</span>
          <div className="chip-grid">
            {HUD_TEMPLATE_OPTIONS.map((t) => (
              <button
                key={t.id}
                className={`chip chip-sm ${visual.template === t.id ? 'chip-active' : ''}`}
                onClick={() =>
                  onChange((p) => ({
                    ...p,
                    template: t.id,
                    position:
                      t.id === 'top-bar'
                        ? 'top-center'
                        : t.id === 'corner-bug'
                        ? 'top-left'
                        : 'bottom-center'
                  }))
                }
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field mt-sm">
          <span>Score HUD Theme</span>
          <div className="hud-theme-grid">
            {HUD_THEME_OPTIONS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`hud-theme-pill ${
                  visual.theme === t.id ? 'hud-theme-pill-active' : ''
                }`}
                onClick={() => onChange((p) => ({ ...p, theme: t.id }))}
              >
                <span
                  className="hud-swatch"
                  style={{
                    background: t.bgPreview,
                    borderColor: t.accentColor
                  }}
                >
                  <span className="hud-swatch-dot" style={{ background: t.accentColor }} />
                </span>
                <span className="hud-theme-label">{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="field mt-sm">
          <span>Screen Position (or drag directly on video)</span>
          <div className="chip-grid">
            {POSITIONS.map((pos) => (
              <button
                key={pos.id}
                className={`chip chip-sm ${visual.position === pos.id ? 'chip-active' : ''}`}
                onClick={() => onChange((p) => ({ ...p, position: pos.id }))}
              >
                {pos.label}
              </button>
            ))}
          </div>
        </div>

        <div className="row-2 mt-sm">
          <label className="field">
            <span>Scale ({Math.round(visual.scale * 100)}%)</span>
            <input
              type="range"
              min={0.65}
              max={1.3}
              step={0.05}
              value={visual.scale}
              onChange={(e) => onChange((p) => ({ ...p, scale: Number(e.target.value) }))}
            />
          </label>
          <label className="field">
            <span>Opacity ({Math.round(visual.opacity * 100)}%)</span>
            <input
              type="range"
              min={0.5}
              max={1}
              step={0.02}
              value={visual.opacity}
              onChange={(e) => onChange((p) => ({ ...p, opacity: Number(e.target.value) }))}
            />
          </label>
        </div>
      </div>
    </div>
  );
};
