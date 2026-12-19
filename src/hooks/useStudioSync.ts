import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CricketMatchState,
  CricketTournament,
  OverlayConfig,
  ScoreboardVisualConfig
} from '../types/cricket';

export interface SyncedStudioPayload {
  tournaments: CricketTournament[];
  activeTournamentId: string;
  match: CricketMatchState | null;
  visual: ScoreboardVisualConfig;
  overlay: OverlayConfig;
}

export interface RemoteCommandMessage {
  command: 'toggle-record' | 'toggle-mic' | 'snapshot' | 'trigger-sfx';
  payload?: unknown;
}

function getSignalWsUrl() {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/signal`;
}

export function useStudioSync(options: {
  role: 'camera' | 'scorer';
  roomId: string;
  enabled: boolean;
  state: SyncedStudioPayload;
  onRemoteStateReceived: (state: SyncedStudioPayload) => void;
  onRemoteCommand?: (cmd: RemoteCommandMessage) => void;
}) {
  const { role, roomId, enabled, state, onRemoteStateReceived, onRemoteCommand } = options;

  const [wsConnected, setWsConnected] = useState(false);
  const [peerOnline, setPeerOnline] = useState(false);
  const [scorerCount, setScorerCount] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const latestStateRef = useRef(state);
  const onRemoteStateRef = useRef(onRemoteStateReceived);
  const onRemoteCmdRef = useRef(onRemoteCommand);

  useEffect(() => {
    latestStateRef.current = state;
  }, [state]);

  useEffect(() => {
    onRemoteStateRef.current = onRemoteStateReceived;
  }, [onRemoteStateReceived]);

  useEffect(() => {
    onRemoteCmdRef.current = onRemoteCommand;
  }, [onRemoteCommand]);

  useEffect(() => {
    if (!enabled || !roomId.trim()) {
      setWsConnected(false);
      setPeerOnline(false);
      setScorerCount(0);
      return;
    }

    let closedByCleanup = false;
    let reconnectTimer = 0;

    const connect = () => {
      if (closedByCleanup) return;
      const ws = new WebSocket(getSignalWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        if (role === 'camera') {
          ws.send(
            JSON.stringify({
              type: 'camera-sync-join',
              roomId: roomId.trim(),
              state: latestStateRef.current
            })
          );
        } else {
          ws.send(
            JSON.stringify({
              type: 'scorer-join',
              roomId: roomId.trim()
            })
          );
        }
      };

      ws.onmessage = (evt) => {
        let msg;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }

        if (msg.type === 'camera-sync-ready') {
          const count = Number(msg.scorerCount) || 0;
          setScorerCount(count);
          setPeerOnline(count > 0);
        } else if (msg.type === 'scorer-count') {
          const count = Number(msg.count) || 0;
          setScorerCount(count);
          if (role === 'camera') setPeerOnline(count > 0);
        } else if (msg.type === 'scorer-joined-ack') {
          setPeerOnline(Boolean(msg.cameraOnline));
          if (msg.state) {
            onRemoteStateRef.current(msg.state as SyncedStudioPayload);
          }
        } else if (msg.type === 'camera-online') {
          setPeerOnline(true);
          if (msg.state) {
            onRemoteStateRef.current(msg.state as SyncedStudioPayload);
          }
        } else if (msg.type === 'camera-offline') {
          setPeerOnline(false);
        } else if (msg.type === 'studio-state-sync' && msg.state) {
          onRemoteStateRef.current(msg.state as SyncedStudioPayload);
        } else if (msg.type === 'remote-command' && onRemoteCmdRef.current) {
          onRemoteCmdRef.current({
            command: msg.command,
            payload: msg.payload
          });
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 1800);
        }
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      setPeerOnline(false);
    };
  }, [enabled, role, roomId]);

  const pushState = useCallback((nextState: SyncedStudioPayload) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'studio-state-push', state: nextState }));
    }
  }, []);

  const sendRemoteCommand = useCallback(
    (command: RemoteCommandMessage['command'], payload?: unknown) => {
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'remote-command', command, payload }));
      }
    },
    []
  );

  return {
    wsConnected,
    peerOnline,
    scorerCount,
    pushState,
    sendRemoteCommand
  };
}
