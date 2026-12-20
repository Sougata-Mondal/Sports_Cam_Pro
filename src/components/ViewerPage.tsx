import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Radio, Users, Volume2, VolumeX, ArrowLeft } from 'lucide-react';

interface ViewerMeta {
  tournamentTitle?: string;
  teamA?: string;
  teamB?: string;
  scoreText?: string;
  sportLabel?: string;
}

interface ViewerPageProps {
  roomId: string;
}

export const ViewerPage: React.FC<ViewerPageProps> = ({ roomId }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<'connecting' | 'waiting' | 'live' | 'offline'>('connecting');
  const [viewerCount, setViewerCount] = useState(0);
  const [muted, setMuted] = useState(true);
  const [meta, setMeta] = useState<ViewerMeta | null>(null);

  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/signal`);
    let pc: RTCPeerConnection | null = null;

    const createPeer = () => {
      if (pc) pc.close();
      pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
      });
      pc.ontrack = (event) => {
        if (videoRef.current && event.streams[0]) {
          videoRef.current.srcObject = event.streams[0];
          setStatus('live');
        }
      };
      pc.onicecandidate = (e) => {
        if (e.candidate && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ice-candidate', candidate: e.candidate }));
        }
      };
      return pc;
    };

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'viewer-join', roomId }));
    };

    ws.onmessage = async (evt) => {
      const msg = JSON.parse(evt.data);
      if (msg.type === 'joined-as-viewer') {
        if (msg.meta) setMeta(msg.meta);
        setStatus(msg.broadcasterOnline ? 'connecting' : 'waiting');
      } else if (msg.type === 'broadcaster-online') {
        if (msg.meta) setMeta(msg.meta);
        setStatus('connecting');
      } else if (msg.type === 'broadcaster-offline') {
        setStatus('offline');
        if (videoRef.current) videoRef.current.srcObject = null;
      } else if (msg.type === 'viewer-count') {
        setViewerCount(msg.count || 0);
      } else if (msg.type === 'meta-update') {
        setMeta(msg.meta);
      } else if (msg.type === 'offer') {
        const peer = createPeer();
        await peer.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        ws.send(JSON.stringify({ type: 'answer', sdp: answer }));
      } else if (msg.type === 'ice-candidate' && msg.candidate && pc) {
        await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
      }
    };

    ws.onclose = () => {
      setStatus('offline');
    };

    return () => {
      if (pc) pc.close();
      ws.close();
    };
  }, [roomId]);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    const orientationApi = screen.orientation as {
      lock?: (mode: string) => Promise<void>;
      unlock?: () => void;
    };
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      try {
        orientationApi?.unlock?.();
      } catch {
        // ignore
      }
    } else {
      containerRef.current
        .requestFullscreen()
        .then(() => {
          orientationApi?.lock?.('landscape')?.catch?.(() => {});
        })
        .catch(() => {});
    }
  };

  return (
    <div className="viewer-shell">
      <header className="viewer-header">
        <div className="viewer-brand">
          <a href="/" className="btn btn-ghost btn-sm">
            <ArrowLeft size={16} /> Studio
          </a>
          <span className="live-dot-badge" data-live={status === 'live'}>
            <Radio size={14} /> {status === 'live' ? 'LIVE BROADCAST' : status.toUpperCase()}
          </span>
          <div>
            <h1>{meta?.tournamentTitle || `Room: ${roomId}`}</h1>
            {meta?.scoreText && <p>{meta.scoreText}</p>}
          </div>
        </div>
        <div className="viewer-actions">
          <span className="viewer-pill">
            <Users size={14} /> {viewerCount} watching
          </span>
          <button className="btn btn-secondary btn-sm" onClick={() => setMuted((m) => !m)}>
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            {muted ? 'Unmute Audio' : 'Sound On'}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={toggleFullscreen}>
            <Maximize2 size={16} /> Fullscreen
          </button>
        </div>
      </header>

      <main className="viewer-stage" ref={containerRef}>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={muted}
          className="viewer-video"
        />
        {status !== 'live' && (
          <div className="viewer-overlay-msg">
            <Radio size={40} className="pulse-icon" />
            <h2>
              {status === 'waiting' && `Waiting for broadcast in "${roomId}"...`}
              {status === 'connecting' && 'Connecting to live sports feed...'}
              {status === 'offline' && 'Broadcast ended or offline'}
            </h2>
            <p>Keep this tab open — the video stream starts automatically when the broadcaster goes live.</p>
          </div>
        )}
      </main>
    </div>
  );
};
