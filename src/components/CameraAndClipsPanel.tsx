import React from 'react';
import {
  Camera,
  Download,
  Film,
  FlipHorizontal,
  Mic,
  MicOff,
  Monitor,
  RefreshCw,
  Sparkles,
  Trash2,
  Video
} from 'lucide-react';
import { CameraSettings, RecordedClip } from '../types/cricket';
import { formatClock } from '../utils/canvasScoreboard';

interface CameraAndClipsPanelProps {
  settings: CameraSettings;
  setSettings: React.Dispatch<React.SetStateAction<CameraSettings>>;
  videoDevices: MediaDeviceInfo[];
  audioDevices: MediaDeviceInfo[];
  audioLevel: number;
  clips: RecordedClip[];
  onStartCamera: (override?: Partial<CameraSettings>) => void;
  onStartScreenShare: () => void;
  onLoadVideoFile: (file: File) => void;
  onUseDemoMode: () => void;
  onDeleteClip: (id: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const CameraAndClipsPanel: React.FC<CameraAndClipsPanelProps> = ({
  settings,
  setSettings,
  videoDevices,
  audioDevices,
  audioLevel,
  clips,
  onStartCamera,
  onStartScreenShare,
  onLoadVideoFile,
  onUseDemoMode,
  onDeleteClip
}) => {
  return (
    <div className="panel-stack">
      {/* Video Source Switcher */}
      <div className="card">
        <div className="card-header">
          <span><Video size={14} /> Video Source</span>
          <button
            className="btn btn-secondary btn-xs"
            onClick={() =>
              onStartCamera({
                deviceId: '',
                facingMode: settings.facingMode === 'environment' ? 'user' : 'environment'
              })
            }
            title="Switch between Back and Front camera"
          >
            <RefreshCw size={12} />{' '}
            {settings.facingMode === 'environment' ? 'Back Cam' : 'Front Cam'}
          </button>
        </div>

        <div className="chip-grid">
          <button
            className={`chip ${settings.sourceMode === 'camera' ? 'chip-active' : ''}`}
            onClick={() => onStartCamera()}
          >
            <Camera size={13} /> Live Camera
          </button>
          <button
            className={`chip ${settings.sourceMode === 'screen' ? 'chip-active' : ''}`}
            onClick={onStartScreenShare}
          >
            <Monitor size={13} /> Screen / Window
          </button>
          <label className={`chip ${settings.sourceMode === 'video-file' ? 'chip-active' : ''}`}>
            <Film size={13} /> Video File
            <input
              type="file"
              accept="video/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onLoadVideoFile(file);
              }}
            />
          </label>
          <button
            className={`chip ${settings.sourceMode === 'demo' ? 'chip-active' : ''}`}
            onClick={onUseDemoMode}
          >
            <Sparkles size={13} /> Demo Pitch
          </button>
        </div>

        <div className="row-2 mt-sm">
          <label className="field">
            <span>Camera Device</span>
            <select
              value={settings.deviceId}
              onChange={(e) => onStartCamera({ deviceId: e.target.value })}
            >
              <option value="">
                {settings.facingMode === 'environment'
                  ? 'Default (Back Camera)'
                  : 'Default (Front Camera)'}
              </option>
              {videoDevices.map((d, idx) => (
                <option key={d.deviceId || idx} value={d.deviceId}>
                  {d.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Microphone</span>
            <select
              value={settings.audioDeviceId}
              onChange={(e) => onStartCamera({ audioDeviceId: e.target.value })}
            >
              <option value="">Default Mic</option>
              {audioDevices.map((d, idx) => (
                <option key={d.deviceId || idx} value={d.deviceId}>
                  {d.label || `Microphone ${idx + 1}`}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="row-3 mt-sm">
          <label className="field">
            <span>Resolution</span>
            <select
              value={settings.resolution}
              onChange={(e) =>
                onStartCamera({ resolution: e.target.value as CameraSettings['resolution'] })
              }
            >
              <option value="1280x720">720p HD</option>
              <option value="1920x1080">1080p Full HD</option>
              <option value="3840x2160">4K UHD</option>
            </select>
          </label>
          <label className="field">
            <span>Frame Rate</span>
            <select
              value={settings.fps}
              onChange={(e) => onStartCamera({ fps: Number(e.target.value) as 30 | 60 })}
            >
              <option value={30}>30 FPS</option>
              <option value={60}>60 FPS</option>
            </select>
          </label>
          <div className="field field-btn-align">
            <span>Flip</span>
            <button
              className={`btn btn-sm ${settings.mirror ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSettings((p) => ({ ...p, mirror: !p.mirror }))}
            >
              <FlipHorizontal size={14} /> Mirror
            </button>
          </div>
        </div>
      </div>

      {/* Camera Lens & Audio Controls */}
      <div className="card">
        <div className="card-header">
          <span>Lens, Color & Audio Mixer</span>
          <button
            className="btn btn-ghost btn-xs"
            onClick={() =>
              setSettings((p) => ({ ...p, zoom: 1, panX: 0, panY: 0, brightness: 100, contrast: 100 }))
            }
          >
            Reset Lens
          </button>
        </div>

        <div className="row-2">
          <label className="field">
            <span>Digital Zoom ({settings.zoom.toFixed(1)}x)</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.1}
              value={settings.zoom}
              onChange={(e) => setSettings((p) => ({ ...p, zoom: Number(e.target.value) }))}
            />
          </label>
          <label className="field">
            <span>Brightness ({settings.brightness}%)</span>
            <input
              type="range"
              min={70}
              max={135}
              value={settings.brightness}
              onChange={(e) => setSettings((p) => ({ ...p, brightness: Number(e.target.value) }))}
            />
          </label>
        </div>

        <div className="audio-mixer mt-sm">
          <button
            className={`btn btn-sm ${settings.micEnabled ? 'btn-secondary' : 'btn-danger'}`}
            onClick={() => setSettings((p) => ({ ...p, micEnabled: !p.micEnabled }))}
          >
            {settings.micEnabled ? <Mic size={14} /> : <MicOff size={14} />}
            {settings.micEnabled ? 'Mic Active' : 'Muted'}
          </button>
          <div className="vu-meter">
            <div className="vu-fill" style={{ width: `${audioLevel}%` }} />
          </div>
          <label className="gain-slider">
            <span>Gain</span>
            <input
              type="range"
              min={0}
              max={2}
              step={0.1}
              value={settings.micGain}
              onChange={(e) => setSettings((p) => ({ ...p, micGain: Number(e.target.value) }))}
            />
          </label>
        </div>
      </div>

      {/* Recorded Clips */}
      <div className="card">
        <div className="card-header">
          <span>Recorded Broadcasts ({clips.length})</span>
        </div>
        {clips.length === 0 ? (
          <p className="muted-note">
            Click <strong>Record</strong> above the preview to record your match with the live scoreboard baked in.
          </p>
        ) : (
          <div className="clips-list">
            {clips.map((clip) => (
              <div key={clip.id} className="clip-item">
                <div className="clip-meta">
                  <div className="clip-name">{clip.name}</div>
                  <div className="clip-sub">
                    {formatClock(clip.durationSec)} • {formatBytes(clip.sizeBytes)} • {clip.createdAt}
                  </div>
                </div>
                <div className="clip-actions">
                  <a
                    href={clip.url}
                    download={clip.name}
                    className="btn btn-primary btn-xs"
                  >
                    <Download size={13} /> Save
                  </a>
                  <button
                    className="btn btn-ghost btn-xs"
                    onClick={() => onDeleteClip(clip.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
