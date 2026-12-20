import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Megaphone,
  Radio,
  Sparkles,
  Tv,
  Upload,
  Volume2
} from 'lucide-react';
import { BroadcastState, CricketTeam, OverlayConfig } from '../types/cricket';
import { SoundCue } from '../utils/soundEffects';

interface OverlaysAndBroadcastPanelProps {
  overlay: OverlayConfig;
  setOverlay: React.Dispatch<React.SetStateAction<OverlayConfig>>;
  batTeam: CricketTeam | null;
  bowlTeam: CricketTeam | null;
  broadcastState: BroadcastState;
  scorerCount?: number;
  lanUrls: string[];
  onSetRoomId: (roomId: string) => void;
  onStartWebRTC: (roomId?: string) => void;
  onStopWebRTC: () => void;
  onStartRtmp: (url: string) => void;
  onStopRtmp: () => void;
  onTriggerBanner: (
    text: string,
    subtext: string,
    color: string,
    variant?: 'scorecard-swipe' | 'top'
  ) => void;
  onTriggerSfx: (cue: SoundCue) => void;
}

export const OverlaysAndBroadcastPanel: React.FC<OverlaysAndBroadcastPanelProps> = ({
  overlay,
  setOverlay,
  batTeam,
  bowlTeam,
  broadcastState,
  scorerCount = 0,
  lanUrls,
  onSetRoomId,
  onStartWebRTC,
  onStopWebRTC,
  onStartRtmp,
  onStopRtmp,
  onTriggerBanner,
  onTriggerSfx
}) => {
  const [customBannerText, setCustomBannerText] = useState('INNINGS BREAK');
  const [customBannerSub, setCustomBannerSub] = useState('Stay tuned for the chase!');
  const [rtmpInput, setRtmpInput] = useState(
    broadcastState.rtmpUrl || 'rtmp://a.rtmp.youtube.com/live2/YOUR-STREAM-KEY'
  );
  const [copiedUrl, setCopiedUrl] = useState(false);

  const watchPath = `/?watch=${encodeURIComponent(broadcastState.roomId)}`;
  const localWatchUrl = `${window.location.origin}${watchPath}`;
  const scorerPath = `/?scorer=${encodeURIComponent(broadcastState.roomId)}`;
  const localScorerUrl = `${window.location.origin}${scorerPath}`;
  const [copiedScorer, setCopiedScorer] = useState(false);

  const copyLink = (url: string) => {
    navigator.clipboard.writeText(url).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const handleWatermarkFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setOverlay((p) => ({ ...p, watermarkDataUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="panel-stack">
      {/* Live Broadcast Room */}
      <div className="card card-accent">
        <div className="card-header">
          <span><Radio size={14} /> Live Cricket Broadcast Room</span>
          {broadcastState.isLiveWebRTC && (
            <span className="status-pill status-live">
              ON AIR • {broadcastState.viewerCount} viewers
            </span>
          )}
        </div>

        <div className="row-2">
          <label className="field">
            <span>Room ID</span>
            <input
              type="text"
              value={broadcastState.roomId}
              disabled={broadcastState.isLiveWebRTC}
              onChange={(e) => onSetRoomId(e.target.value)}
            />
          </label>
          <div className="field field-btn-align">
            <span>Stream Control</span>
            {broadcastState.isLiveWebRTC ? (
              <button className="btn btn-danger btn-sm" onClick={onStopWebRTC}>
                Stop Live Broadcast
              </button>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={() => onStartWebRTC()}>
                <Radio size={14} /> Go Live Now
              </button>
            )}
          </div>
        </div>

        <div className="share-box mt-sm">
          <div className="share-label">Viewer Link (Share with anyone on your network):</div>
          <div className="share-row">
            <input type="text" readOnly value={localWatchUrl} />
            <button className="btn btn-secondary btn-xs" onClick={() => copyLink(localWatchUrl)}>
              {copiedUrl ? <Check size={13} /> : <Copy size={13} />}
              {copiedUrl ? 'Copied' : 'Copy'}
            </button>
            <a href={watchPath} target="_blank" rel="noreferrer" className="btn btn-secondary btn-xs">
              <ExternalLink size={13} /> Open
            </a>
          </div>
          {lanUrls.length > 0 && (
            <div className="lan-hint">
              Phone/TV on same Wi-Fi: <code>{`${lanUrls[0]}${watchPath}`}</code>
            </div>
          )}
        </div>

        <div className="share-box mt-sm">
          <div className="row-between" style={{ marginBottom: 6 }}>
            <span className="share-label" style={{ marginBottom: 0 }}>
              2nd Device Remote Scorer Link (Room: <strong>{broadcastState.roomId}</strong>):
            </span>
            <span className={`status-pill ${scorerCount > 0 ? 'status-ok' : 'status-warn'}`}>
              {scorerCount > 0 ? `${scorerCount} Scorer Connected` : 'No Scorer Linked'}
            </span>
          </div>
          <div className="share-row">
            <input type="text" readOnly value={localScorerUrl} />
            <button
              className="btn btn-secondary btn-xs"
              onClick={() => {
                navigator.clipboard.writeText(localScorerUrl).catch(() => {});
                setCopiedScorer(true);
                setTimeout(() => setCopiedScorer(false), 1800);
              }}
            >
              {copiedScorer ? <Check size={13} /> : <Copy size={13} />}
              {copiedScorer ? 'Copied' : 'Copy'}
            </button>
            <a href={scorerPath} target="_blank" rel="noreferrer" className="btn btn-secondary btn-xs">
              <ExternalLink size={13} /> Open
            </a>
          </div>
        </div>
      </div>

      {/* RTMP Streaming */}
      <div className="card">
        <div className="card-header">
          <span><Tv size={14} /> YouTube / Facebook / Custom RTMP</span>
          <span className={`status-pill ${broadcastState.ffmpegAvailable ? 'status-ok' : 'status-warn'}`}>
            {broadcastState.ffmpegAvailable ? 'FFmpeg Ready' : 'FFmpeg Optional'}
          </span>
        </div>

        <label className="field">
          <span>RTMP Server + Stream Key</span>
          <input
            type="text"
            value={rtmpInput}
            onChange={(e) => setRtmpInput(e.target.value)}
            placeholder="rtmp://a.rtmp.youtube.com/live2/xxxx-xxxx-xxxx"
          />
        </label>

        <div className="row-between mt-sm">
          {broadcastState.isStreamingRtmp ? (
            <button className="btn btn-danger btn-sm" onClick={onStopRtmp}>
              Stop RTMP Stream
            </button>
          ) : (
            <button
              className="btn btn-secondary btn-sm"
              disabled={!broadcastState.ffmpegAvailable}
              onClick={() => onStartRtmp(rtmpInput)}
            >
              Push to RTMP
            </button>
          )}
          <span className="muted-note">
            {broadcastState.rtmpError
              ? broadcastState.rtmpError
              : broadcastState.ffmpegAvailable
              ? `Status: ${broadcastState.rtmpStatus}`
              : 'Install FFmpeg in PATH to enable direct RTMP push'}
          </span>
        </div>
      </div>

      {/* Cricket Celebration Banners & SFX */}
      <div className="card">
        <div className="card-header">
          <span><Sparkles size={14} /> Cricket Banners & Soundboard</span>
        </div>
        <div className="chip-grid">
          <button
            className="btn btn-primary btn-xs"
            onClick={() => {
              onTriggerBanner(
                'FOUR!',
                `${batTeam ? batTeam.name : 'Great'} boundary!`,
                '#0284c7',
                'scorecard-swipe'
              );
            }}
          >
            FOUR!
          </button>
          <button
            className="btn btn-primary btn-xs"
            onClick={() => {
              onTriggerBanner('MAXIMUM SIX!', 'Into the crowd!', '#16a34a', 'scorecard-swipe');
            }}
          >
            SIX!
          </button>
          <button
            className="btn btn-danger btn-xs"
            onClick={() => {
              onTriggerBanner(
                'WICKET!',
                `${bowlTeam ? bowlTeam.name : 'Bowling team'} strikes!`,
                '#dc2626',
                'scorecard-swipe'
              );
            }}
          >
            WICKET!
          </button>
          <button
            className="btn btn-warning btn-xs"
            onClick={() => {
              const vsText =
                batTeam && bowlTeam ? `${batTeam.shortName} vs ${bowlTeam.shortName}` : 'Official Break';
              onTriggerBanner('DRINKS BREAK', vsText, '#d97706');
            }}
          >
            DRINKS
          </button>
        </div>

        <div className="row-2 mt-sm">
          <input
            type="text"
            value={customBannerText}
            onChange={(e) => setCustomBannerText(e.target.value)}
            placeholder="Banner Headline"
          />
          <div className="inline-input-btn">
            <input
              type="text"
              value={customBannerSub}
              onChange={(e) => setCustomBannerSub(e.target.value)}
              placeholder="Subtitle"
            />
            <button
              className="btn btn-primary btn-xs"
              onClick={() => onTriggerBanner(customBannerText, customBannerSub, '#38bdf8')}
            >
              Show
            </button>
          </div>
        </div>

        <div className="sfx-bar mt-sm">
          <span><Volume2 size={13} /> SFX:</span>
          <button className="btn btn-ghost btn-xs" onClick={() => onTriggerSfx('whistle')}>Whistle</button>
          <button className="btn btn-ghost btn-xs" onClick={() => onTriggerSfx('horn')}>Stadium Horn</button>
          <button className="btn btn-ghost btn-xs" onClick={() => onTriggerSfx('buzzer')}>Buzzer</button>
          <button className="btn btn-ghost btn-xs" onClick={() => onTriggerSfx('chime')}>Chime</button>
        </div>
      </div>

      {/* Free Break HUD (Between Matches) */}
      <div className="card">
        <div className="card-header">
          <span>Break / Idle Score HUD</span>
          <button
            className={`btn btn-xs ${overlay.hudMode === 'break' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() =>
              setOverlay((p) => ({
                ...p,
                hudMode: p.hudMode === 'break' ? 'auto' : 'break'
              }))
            }
          >
            {overlay.hudMode === 'break' ? 'Break HUD On' : 'Auto (Break when idle)'}
          </button>
        </div>
        <div className="row-2">
          <label className="field">
            <span>Main Heading</span>
            <input
              type="text"
              value={overlay.breakHeading || ''}
              onChange={(e) => setOverlay((p) => ({ ...p, breakHeading: e.target.value }))}
              placeholder="e.g. NEXT MATCH COMING SOON"
            />
          </label>
          <label className="field">
            <span>Subheading</span>
            <input
              type="text"
              value={overlay.breakSubheading || ''}
              onChange={(e) => setOverlay((p) => ({ ...p, breakSubheading: e.target.value }))}
              placeholder="e.g. Match 2 starts at 4:00 PM"
            />
          </label>
        </div>
      </div>

      {/* Lower Third, Ticker & Watermark */}
      <div className="card">
        <div className="card-header">
          <span><Megaphone size={14} /> Lower-Third, Ticker & Watermark</span>
        </div>

        <div className="toggle-row">
          <label className="toggle-inline">
            <input
              type="checkbox"
              checked={overlay.showLowerThird}
              onChange={(e) => setOverlay((p) => ({ ...p, showLowerThird: e.target.checked }))}
            />
            Show Lower-Third Card
          </label>
          <label className="toggle-inline">
            <input
              type="checkbox"
              checked={overlay.showTicker}
              onChange={(e) => setOverlay((p) => ({ ...p, showTicker: e.target.checked }))}
            />
            Scrolling Ticker
          </label>
        </div>

        <div className="row-2 mt-sm">
          <label className="field">
            <span>Lower-Third Title</span>
            <input
              type="text"
              value={overlay.lowerThirdTitle}
              onChange={(e) => setOverlay((p) => ({ ...p, lowerThirdTitle: e.target.value }))}
            />
          </label>
          <label className="field">
            <span>Lower-Third Subtitle</span>
            <input
              type="text"
              value={overlay.lowerThirdSubtitle}
              onChange={(e) => setOverlay((p) => ({ ...p, lowerThirdSubtitle: e.target.value }))}
            />
          </label>
        </div>

        <label className="field mt-sm">
          <span>Ticker Text</span>
          <input
            type="text"
            value={overlay.tickerText}
            onChange={(e) => setOverlay((p) => ({ ...p, tickerText: e.target.value }))}
          />
        </label>

        <div className="row-2 mt-sm">
          <label className="field">
            <span>Channel Watermark Text</span>
            <input
              type="text"
              value={overlay.watermarkText}
              onChange={(e) => setOverlay((p) => ({ ...p, watermarkText: e.target.value }))}
              placeholder="CRICKET CAM PRO"
            />
          </label>
          <div className="field">
            <span>Watermark Logo (PNG)</span>
            <div className="logo-upload-row">
              <label className="btn btn-secondary btn-xs upload-btn">
                <Upload size={12} /> Upload Logo
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => handleWatermarkFile(e.target.files?.[0])}
                />
              </label>
              {overlay.watermarkDataUrl && (
                <button
                  className="btn btn-ghost btn-xs"
                  onClick={() => setOverlay((p) => ({ ...p, watermarkDataUrl: undefined }))}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
