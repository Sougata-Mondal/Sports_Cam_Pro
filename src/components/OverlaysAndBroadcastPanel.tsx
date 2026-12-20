import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Radio,
  Tv
} from 'lucide-react';
import { BroadcastState, OverlayConfig } from '../types/cricket';

interface OverlaysAndBroadcastPanelProps {
  overlay: OverlayConfig;
  setOverlay: React.Dispatch<React.SetStateAction<OverlayConfig>>;
  broadcastState: BroadcastState;
  scorerCount?: number;
  lanUrls: string[];
  onSetRoomId: (roomId: string) => void;
  onStartWebRTC: (roomId?: string) => void;
  onStopWebRTC: () => void;
  onStartRtmp: (url: string) => void;
  onStopRtmp: () => void;
}

export const OverlaysAndBroadcastPanel: React.FC<OverlaysAndBroadcastPanelProps> = ({
  overlay,
  setOverlay,
  broadcastState,
  scorerCount = 0,
  lanUrls,
  onSetRoomId,
  onStartWebRTC,
  onStopWebRTC,
  onStartRtmp,
  onStopRtmp
}) => {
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
    </div>
  );
};
