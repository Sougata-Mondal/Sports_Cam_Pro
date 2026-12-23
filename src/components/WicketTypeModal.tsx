import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { CricketPlayer, WicketType } from '../types/cricket';
import { WICKET_TYPE_OPTIONS } from '../presets/cricketDefaults';

export interface WicketConfirmPayload {
  wicketType: WicketType;
  outPlayerId: string;
  fielderName: string;
  completedRuns: number;
}

interface WicketTypeModalProps {
  isOpen: boolean;
  onClose: () => void;
  strikerId: string;
  nonStrikerId: string;
  activeBatPlayers: CricketPlayer[];
  activeBowlPlayers: CricketPlayer[];
  bowlerName: string;
  onConfirm: (payload: WicketConfirmPayload) => void;
}

export const WicketTypeModal: React.FC<WicketTypeModalProps> = ({
  isOpen,
  onClose,
  strikerId,
  nonStrikerId,
  activeBatPlayers,
  activeBowlPlayers,
  bowlerName,
  onConfirm
}) => {
  const [wicketType, setWicketType] = useState<WicketType>('bowled');
  const [outPlayerId, setOutPlayerId] = useState<string>(strikerId);
  const [fielderName, setFielderName] = useState<string>('');
  const [completedRuns, setCompletedRuns] = useState<number>(0);

  useEffect(() => {
    if (!isOpen) return;
    setWicketType('bowled');
    setOutPlayerId(strikerId || activeBatPlayers[0]?.id || '');
    setFielderName('');
    setCompletedRuns(0);
  }, [isOpen, strikerId, activeBatPlayers]);

  if (!isOpen) return null;

  const striker = activeBatPlayers.find((p) => p.id === strikerId);
  const nonStriker = activeBatPlayers.find((p) => p.id === nonStrikerId);
  const selectedTypeMeta = WICKET_TYPE_OPTIONS.find((w) => w.id === wicketType);

  return (
    <div
      className="wicket-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Wicket Type"
    >
      <div className="wicket-modal">
        <header className="wicket-modal-header">
          <div className="wicket-modal-title">
            <AlertTriangle size={18} style={{ color: '#ef4444' }} />
            <div>
              <h2>Wicket Type</h2>
              <p>Select how the wicket fell and which player is out</p>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-xs" onClick={onClose}>
            <X size={16} />
          </button>
        </header>

        <div className="wicket-modal-body">
          {/* 1. Wicket Type */}
          <div className="field">
            <span>Wicket Type</span>
            <div className="chip-grid">
              {WICKET_TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`chip chip-sm ${wicketType === opt.id ? 'chip-active' : ''}`}
                  onClick={() => {
                    setWicketType(opt.id);
                    if (opt.id !== 'run-out') {
                      setCompletedRuns(0);
                    }
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Which Player Got Out */}
          <div className="field">
            <span>Which Player Out?</span>
            <div className="row-2">
              {striker && (
                <button
                  type="button"
                  className={`btn btn-sm ${
                    outPlayerId === striker.id ? 'btn-danger' : 'btn-secondary'
                  }`}
                  onClick={() => setOutPlayerId(striker.id)}
                >
                  {striker.name} (Striker)
                </button>
              )}
              {nonStriker && nonStriker.id !== striker?.id && (
                <button
                  type="button"
                  className={`btn btn-sm ${
                    outPlayerId === nonStriker.id ? 'btn-danger' : 'btn-secondary'
                  }`}
                  onClick={() => setOutPlayerId(nonStriker.id)}
                >
                  {nonStriker.name} (Non-Striker)
                </button>
              )}
            </div>
            <select
              className="mt-sm"
              value={outPlayerId}
              onChange={(e) => setOutPlayerId(e.target.value)}
            >
              {activeBatPlayers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.id === strikerId ? ' (Striker)' : p.id === nonStrikerId ? ' (Non-Striker)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* 3. Optional Fielder / Keeper */}
          {selectedTypeMeta?.needsFielder && (
            <div className="row-2">
              <label className="field">
                <span>
                  {wicketType === 'stumped' ? 'Wicketkeeper' : 'Fielder'} (Select)
                </span>
                <select
                  value={fielderName}
                  onChange={(e) => setFielderName(e.target.value)}
                >
                  <option value="">-- Optional / Select --</option>
                  {activeBowlPlayers.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name} {p.isKeeper ? '(WK)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Or Type Name</span>
                <input
                  type="text"
                  value={fielderName}
                  onChange={(e) => setFielderName(e.target.value)}
                  placeholder={`Bowler: ${bowlerName}`}
                />
              </label>
            </div>
          )}

          {/* 4. Completed Runs (especially useful for Run Out) */}
          {wicketType === 'run-out' && (
            <div className="field">
              <span>Runs Completed Before Run Out</span>
              <div className="chip-grid">
                {[0, 1, 2, 3].map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`chip chip-sm ${completedRuns === r ? 'chip-active' : ''}`}
                    onClick={() => setCompletedRuns(r)}
                  >
                    {r} {r === 1 ? 'Run' : 'Runs'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <footer className="wicket-modal-footer">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            disabled={!outPlayerId}
            onClick={() =>
              onConfirm({
                wicketType,
                outPlayerId,
                fielderName: fielderName.trim(),
                completedRuns
              })
            }
          >
            Confirm Wicket
          </button>
        </footer>
      </div>
    </div>
  );
};
