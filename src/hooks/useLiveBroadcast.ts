import { useCallback, useEffect, useRef, useState } from 'react';
import { BroadcastState, CricketMatchState, CricketTeam } from '../types/cricket';
import { formatOvers } from '../utils/canvasScoreboard';

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
};

function getWsUrl(path: string) {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${path}`;
}

export function useLiveBroadcast(
  getOutputStream: () => MediaStream | null,
  match: CricketMatchState | null,
  teamA: CricketTeam | null,
  teamB: CricketTeam | null
) {
  const [state, setState] = useState<BroadcastState>({
    isLiveWebRTC: false,
    roomId: `cricket-${Math.random().toString(36).slice(2, 6)}`,
    viewerCount: 0,
    isStreamingRtmp: false,
    rtmpUrl: '',
    rtmpStatus: 'idle',
    ffmpegAvailable: false
  });
  const [lanUrls, setLanUrls] = useState<string[]>([]);

  const signalWsRef = useRef<WebSocket | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const rtmpWsRef = useRef<WebSocket | null>(null);
  const rtmpRecorderRef = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    fetch('/api/capabilities', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        setState((prev) => ({ ...prev, ffmpegAvailable: Boolean(data.ffmpegAvailable) }));
        if (Array.isArray(data.lanUrls)) {
          setLanUrls(data.lanUrls);
        }
      })
      .catch(() => {});
  }, []);

  const buildMeta = useCallback(() => {
    if (!match || !teamA || !teamB) {
      return {
        tournamentTitle: 'Cricket Live Broadcast',
        sportLabel: 'Cricket Live'
      };
    }
    const batTeam = match.innings.battingTeamId === teamA.id ? teamA : teamB;
    const bowlTeam = match.innings.bowlingTeamId === teamA.id ? teamA : teamB;
    return {
      tournamentTitle: match.matchStage
        ? `${match.tournamentName} (${match.matchStage})`
        : match.tournamentName,
      teamA: batTeam.name,
      teamB: bowlTeam.name,
      scoreText: `${batTeam.shortName} ${match.innings.runs}/${match.innings.wickets} (${formatOvers(match.innings.legalBalls)} ov) vs ${bowlTeam.shortName}`,
      sportLabel: 'Cricket Live'
    };
  }, [match, teamA, teamB]);

  useEffect(() => {
    if (signalWsRef.current && signalWsRef.current.readyState === WebSocket.OPEN && state.isLiveWebRTC) {
      signalWsRef.current.send(JSON.stringify({ type: 'meta-update', meta: buildMeta() }));
    }
  }, [state.isLiveWebRTC, buildMeta]);

  const cleanupPeers = useCallback(() => {
    for (const pc of peersRef.current.values()) {
      pc.close();
    }
    peersRef.current.clear();
  }, []);

  const stopWebRTCBroadcast = useCallback(() => {
    if (signalWsRef.current) {
      if (signalWsRef.current.readyState === WebSocket.OPEN) {
        signalWsRef.current.send(JSON.stringify({ type: 'broadcaster-stop' }));
      }
      signalWsRef.current.close();
      signalWsRef.current = null;
    }
    cleanupPeers();
    setState((prev) => ({ ...prev, isLiveWebRTC: false, viewerCount: 0 }));
  }, [cleanupPeers]);

  const startWebRTCBroadcast = useCallback(
    (customRoomId?: string) => {
      const stream = getOutputStream();
      if (!stream) return;

      const roomId = (customRoomId || state.roomId).trim() || 'live';
      stopWebRTCBroadcast();

      const ws = new WebSocket(getWsUrl('/ws/signal'));
      signalWsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'broadcaster-join',
            roomId,
            meta: buildMeta()
          })
        );
        setState((prev) => ({ ...prev, isLiveWebRTC: true, roomId }));
      };

      ws.onmessage = async (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'viewer-count') {
          setState((prev) => ({ ...prev, viewerCount: msg.count || 0 }));
        } else if (msg.type === 'viewer-joined') {
          const viewerId = msg.viewerId as string;
          const liveStream = getOutputStream();
          if (!liveStream) return;

          const pc = new RTCPeerConnection(ICE_SERVERS);
          peersRef.current.set(viewerId, pc);

          liveStream.getTracks().forEach((track) => {
            pc.addTrack(track, liveStream);
          });

          pc.onicecandidate = (e) => {
            if (e.candidate && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ice-candidate', viewerId, candidate: e.candidate }));
            }
          };

          pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
              pc.close();
              peersRef.current.delete(viewerId);
            }
          };

          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          ws.send(JSON.stringify({ type: 'offer', viewerId, sdp: offer }));
        } else if (msg.type === 'answer') {
          const pc = peersRef.current.get(msg.viewerId);
          if (pc && msg.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          }
        } else if (msg.type === 'ice-candidate' && msg.viewerId) {
          const pc = peersRef.current.get(msg.viewerId);
          if (pc && msg.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
          }
        } else if (msg.type === 'viewer-left') {
          const pc = peersRef.current.get(msg.viewerId);
          if (pc) {
            pc.close();
            peersRef.current.delete(msg.viewerId);
          }
        }
      };

      ws.onclose = () => {
        cleanupPeers();
        setState((prev) => ({ ...prev, isLiveWebRTC: false, viewerCount: 0 }));
      };
    },
    [getOutputStream, state.roomId, stopWebRTCBroadcast, cleanupPeers, buildMeta]
  );

  const stopRtmpBroadcast = useCallback(() => {
    if (rtmpRecorderRef.current && rtmpRecorderRef.current.state !== 'inactive') {
      rtmpRecorderRef.current.stop();
    }
    rtmpRecorderRef.current = null;
    if (rtmpWsRef.current) {
      if (rtmpWsRef.current.readyState === WebSocket.OPEN) {
        rtmpWsRef.current.send(JSON.stringify({ type: 'stop-rtmp' }));
      }
      rtmpWsRef.current.close();
      rtmpWsRef.current = null;
    }
    setState((prev) => ({ ...prev, isStreamingRtmp: false, rtmpStatus: 'idle' }));
  }, []);

  const startRtmpBroadcast = useCallback(
    (rtmpUrl: string) => {
      const stream = getOutputStream();
      if (!stream) return;
      stopRtmpBroadcast();

      setState((prev) => ({
        ...prev,
        rtmpUrl,
        rtmpStatus: 'connecting',
        rtmpError: undefined
      }));

      const ws = new WebSocket(getWsUrl('/ws/rtmp'));
      rtmpWsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'start-rtmp', rtmpUrl }));
      };

      ws.onmessage = (evt) => {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'rtmp-started') {
          setState((prev) => ({ ...prev, isStreamingRtmp: true, rtmpStatus: 'streaming' }));
          const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
            ? 'video/webm;codecs=vp8,opus'
            : 'video/webm';
          const recorder = new MediaRecorder(stream, {
            mimeType,
            videoBitsPerSecond: 3_000_000
          });
          rtmpRecorderRef.current = recorder;
          recorder.ondataavailable = (e) => {
            if (e.data.size > 0 && ws.readyState === WebSocket.OPEN) {
              ws.send(e.data);
            }
          };
          recorder.start(500);
        } else if (msg.type === 'rtmp-error') {
          setState((prev) => ({
            ...prev,
            isStreamingRtmp: false,
            rtmpStatus: 'error',
            rtmpError: msg.error
          }));
          stopRtmpBroadcast();
        } else if (msg.type === 'rtmp-stopped') {
          setState((prev) => ({ ...prev, isStreamingRtmp: false, rtmpStatus: 'idle' }));
        }
      };

      ws.onerror = () => {
        setState((prev) => ({
          ...prev,
          isStreamingRtmp: false,
          rtmpStatus: 'error',
          rtmpError: 'RTMP WebSocket connection failed.'
        }));
      };
    },
    [getOutputStream, stopRtmpBroadcast]
  );

  useEffect(() => {
    return () => {
      stopWebRTCBroadcast();
      stopRtmpBroadcast();
    };
  }, [stopWebRTCBroadcast, stopRtmpBroadcast]);

  return {
    broadcastState: state,
    lanUrls,
    setRoomId: (roomId: string) => setState((prev) => ({ ...prev, roomId })),
    startWebRTCBroadcast,
    stopWebRTCBroadcast,
    startRtmpBroadcast,
    stopRtmpBroadcast
  };
}
