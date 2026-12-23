import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CameraSettings,
  CricketMatchState,
  CricketTeam,
  OverlayConfig,
  RecordedClip,
  ScoreboardVisualConfig,
  VirtualBallClip
} from '../types/cricket';
import {
  drawCricketDemoPitch,
  renderCricketOverlay,
  ScoreboardBounds
} from '../utils/canvasScoreboard';
import { playBroadcastSfx, SoundCue } from '../utils/soundEffects';

const RESOLUTION_MAP: Record<CameraSettings['resolution'], { w: number; h: number }> = {
  '1280x720': { w: 1280, h: 720 },
  '1920x1080': { w: 1920, h: 1080 },
  '3840x2160': { w: 3840, h: 2160 }
};

function pickRecorderMimeType(): string {
  const candidates = [
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return 'video/webm';
}

export function useCameraRecorder(
  match: CricketMatchState | null,
  teamA: CricketTeam | null,
  teamB: CricketTeam | null,
  visual: ScoreboardVisualConfig,
  overlay: OverlayConfig,
  isLiveWebRTC: boolean,
  viewerCount: number,
  tournamentMeta?: { name: string; venue?: string } | null
) {
  const [settings, setSettings] = useState<CameraSettings>({
    deviceId: '',
    audioDeviceId: '',
    facingMode: 'environment',
    resolution: '1280x720',
    fps: 30,
    mirror: false,
    zoom: 1,
    panX: 0,
    panY: 0,
    brightness: 100,
    contrast: 100,
    micEnabled: true,
    micGain: 1,
    sourceMode: 'camera'
  });

  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [clips, setClips] = useState<RecordedClip[]>([]);
  const [ballClips, setBallClips] = useState<VirtualBallClip[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoElemRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const micGainNodeRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const outputStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStartRef = useRef<number>(0);
  const scoreboardBoundsRef = useRef<ScoreboardBounds | null>(null);
  const ringCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRingRef = useRef<string[]>([]);
  const lastRingCaptureRef = useRef<number>(0);

  const matchRef = useRef(match);
  const teamARef = useRef(teamA);
  const teamBRef = useRef(teamB);
  const visualRef = useRef(visual);
  const overlayRef = useRef(overlay);
  const settingsRef = useRef(settings);
  const isRecordingRef = useRef(isRecording);
  const isLiveRef = useRef(isLiveWebRTC);
  const viewerCountRef = useRef(viewerCount);
  const tournamentMetaRef = useRef(tournamentMeta);

  useEffect(() => {
    tournamentMetaRef.current = tournamentMeta;
  }, [tournamentMeta]);

  useEffect(() => {
    matchRef.current = match;
  }, [match]);
  useEffect(() => {
    teamARef.current = teamA;
  }, [teamA]);
  useEffect(() => {
    teamBRef.current = teamB;
  }, [teamB]);
  useEffect(() => {
    visualRef.current = visual;
  }, [visual]);
  useEffect(() => {
    overlayRef.current = overlay;
  }, [overlay]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);
  useEffect(() => {
    isLiveRef.current = isLiveWebRTC;
  }, [isLiveWebRTC]);
  useEffect(() => {
    viewerCountRef.current = viewerCount;
  }, [viewerCount]);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setVideoDevices(devices.filter((d) => d.kind === 'videoinput'));
      setAudioDevices(devices.filter((d) => d.kind === 'audioinput'));
    } catch {
      // Ignore permission errors before prompt
    }
  }, []);

  const ensureAudioPipeline = useCallback(() => {
    if (!audioCtxRef.current) {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      audioDestRef.current = ctx.createMediaStreamDestination();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyserRef.current = analyser;
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return {
      ctx: audioCtxRef.current,
      dest: audioDestRef.current!,
      analyser: analyserRef.current!
    };
  }, []);

  const stopActiveMedia = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (videoElemRef.current) {
      videoElemRef.current.srcObject = null;
      videoElemRef.current.removeAttribute('src');
    }
  }, []);

  const attachAudioStream = useCallback(
    (stream: MediaStream) => {
      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) return;
      const { ctx, dest, analyser } = ensureAudioPipeline();
      const source = ctx.createMediaStreamSource(new MediaStream(audioTracks));
      const gainNode = ctx.createGain();
      gainNode.gain.value = settingsRef.current.micEnabled ? settingsRef.current.micGain : 0;
      micGainNodeRef.current = gainNode;
      source.connect(gainNode);
      gainNode.connect(dest);
      gainNode.connect(analyser);
    },
    [ensureAudioPipeline]
  );

  useEffect(() => {
    if (micGainNodeRef.current) {
      micGainNodeRef.current.gain.value = settings.micEnabled ? settings.micGain : 0;
    }
  }, [settings.micEnabled, settings.micGain]);

  const startCamera = useCallback(
    async (overrideSettings?: Partial<CameraSettings>) => {
      const next = { ...settingsRef.current, ...overrideSettings };
      const { w, h } = RESOLUTION_MAP[next.resolution];
      stopActiveMedia();
      setCameraError(null);

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera API requires HTTPS or localhost.');
        }
        const videoConstraints: MediaTrackConstraints = next.deviceId
          ? {
              deviceId: { exact: next.deviceId },
              width: { ideal: w },
              height: { ideal: h },
              frameRate: { ideal: next.fps }
            }
          : {
              facingMode: { ideal: next.facingMode },
              width: { ideal: w },
              height: { ideal: h },
              frameRate: { ideal: next.fps }
            };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: next.audioDeviceId
            ? { deviceId: { exact: next.audioDeviceId }, echoCancellation: true, noiseSuppression: true }
            : { echoCancellation: true, noiseSuppression: true }
        });

        mediaStreamRef.current = stream;
        if (!videoElemRef.current) {
          const v = document.createElement('video');
          v.playsInline = true;
          v.muted = true;
          videoElemRef.current = v;
        }
        videoElemRef.current.srcObject = stream;
        await videoElemRef.current.play();

        attachAudioStream(stream);
        setCameraReady(true);
        setSettings((prev) => ({ ...prev, ...overrideSettings, sourceMode: 'camera' }));
        refreshDevices();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to access camera';
        setCameraError(`${msg} — switched to Demo Cricket Ground so you can test everything.`);
        setCameraReady(false);
        setSettings((prev) => ({ ...prev, sourceMode: 'demo' }));
      }
    },
    [attachAudioStream, refreshDevices, stopActiveMedia]
  );

  const startScreenShare = useCallback(async () => {
    stopActiveMedia();
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: settingsRef.current.fps },
        audio: true
      });
      mediaStreamRef.current = stream;
      if (!videoElemRef.current) {
        const v = document.createElement('video');
        v.playsInline = true;
        v.muted = true;
        videoElemRef.current = v;
      }
      videoElemRef.current.srcObject = stream;
      await videoElemRef.current.play();
      attachAudioStream(stream);
      setCameraReady(true);
      setSettings((prev) => ({ ...prev, sourceMode: 'screen' }));

      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        setSettings((prev) => ({ ...prev, sourceMode: 'demo' }));
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Screen share canceled';
      setCameraError(msg);
    }
  }, [attachAudioStream, stopActiveMedia]);

  const loadVideoFile = useCallback(
    async (file: File) => {
      stopActiveMedia();
      setCameraError(null);
      const url = URL.createObjectURL(file);
      if (!videoElemRef.current) {
        const v = document.createElement('video');
        v.playsInline = true;
        videoElemRef.current = v;
      }
      const v = videoElemRef.current;
      v.src = url;
      v.loop = true;
      v.muted = true;
      await v.play();
      setCameraReady(true);
      setSettings((prev) => ({ ...prev, sourceMode: 'video-file' }));
    },
    [stopActiveMedia]
  );

  const useDemoMode = useCallback(() => {
    stopActiveMedia();
    setCameraError(null);
    setCameraReady(false);
    setSettings((prev) => ({ ...prev, sourceMode: 'demo' }));
  }, [stopActiveMedia]);

  useEffect(() => {
    refreshDevices();
    startCamera();

    const onOrientationChange = () => {
      const track = mediaStreamRef.current?.getVideoTracks()[0];
      if (!track || settingsRef.current.sourceMode !== 'camera') return;
      const { w, h } = RESOLUTION_MAP[settingsRef.current.resolution];
      track
        .applyConstraints({
          width: { ideal: w },
          height: { ideal: h },
          frameRate: { ideal: settingsRef.current.fps }
        })
        .catch(() => {});
    };

    window.addEventListener('orientationchange', onOrientationChange);
    return () => {
      window.removeEventListener('orientationchange', onOrientationChange);
      stopActiveMedia();
    };
  }, []);

  // Main Canvas Compositor Loop
  useEffect(() => {
    let rafId = 0;

    const renderFrame = () => {
      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(renderFrame);
        return;
      }
      const s = settingsRef.current;
      const { w, h } = RESOLUTION_MAP[s.resolution];
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = requestAnimationFrame(renderFrame);
        return;
      }

      const nowMs = performance.now();
      const video = videoElemRef.current;

      ctx.save();
      ctx.fillStyle = '#050811';
      ctx.fillRect(0, 0, w, h);

      if (s.sourceMode !== 'demo' && video && video.readyState >= 2 && video.videoWidth > 0) {
        ctx.filter = `brightness(${s.brightness}%) contrast(${s.contrast}%)`;
        if (s.mirror) {
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
        }

        const vAspect = video.videoWidth / video.videoHeight;
        const cAspect = w / h;
        let drawW = w;
        let drawH = h;
        if (vAspect > cAspect) {
          drawH = h;
          drawW = h * vAspect;
        } else {
          drawW = w;
          drawH = w / vAspect;
        }
        drawW *= s.zoom;
        drawH *= s.zoom;
        const dx = (w - drawW) / 2 + s.panX * w;
        const dy = (h - drawH) / 2 + s.panY * h;
        ctx.drawImage(video, dx, dy, drawW, drawH);
      } else {
        const m = matchRef.current;
        const tA = teamARef.current;
        const tB = teamBRef.current;
        const bat = m && tA && tB ? (m.innings.battingTeamId === tA.id ? tA : tB) : null;
        const bowl = m && tA && tB ? (m.innings.bowlingTeamId === tA.id ? tA : tB) : null;
        drawCricketDemoPitch(ctx, w, h, nowMs, bat, bowl);
      }
      ctx.restore();

      // Sample clean video frames into rolling 4s virtual ring buffer (~12 FPS) for LBW replay
      if (nowMs - lastRingCaptureRef.current >= 84) {
        lastRingCaptureRef.current = nowMs;
        if (!ringCanvasRef.current) {
          const rc = document.createElement('canvas');
          rc.width = 480;
          rc.height = 270;
          ringCanvasRef.current = rc;
        }
        const rctx = ringCanvasRef.current.getContext('2d');
        if (rctx) {
          rctx.drawImage(canvas, 0, 0, 480, 270);
          try {
            const frameUrl = ringCanvasRef.current.toDataURL('image/jpeg', 0.62);
            const ring = frameRingRef.current;
            ring.push(frameUrl);
            if (ring.length > 48) {
              ring.shift();
            }
          } catch {
            // ignore tainted canvas errors
          }
        }
      }

      scoreboardBoundsRef.current = renderCricketOverlay(
        ctx,
        w,
        h,
        matchRef.current,
        teamARef.current,
        teamBRef.current,
        visualRef.current,
        overlayRef.current,
        Date.now(),
        isRecordingRef.current,
        isLiveRef.current,
        viewerCountRef.current,
        tournamentMetaRef.current
      );

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!analyserRef.current || !settingsRef.current.micEnabled) {
        setAudioLevel(0);
        return;
      }
      const data = new Uint8Array(analyserRef.current.frequencyBinCount);
      analyserRef.current.getByteFrequencyData(data);
      const avg = data.reduce((a, b) => a + b, 0) / data.length;
      setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      setRecordingSeconds(Math.floor((Date.now() - recordingStartRef.current) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const getOutputStream = useCallback((): MediaStream | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;

    if (!outputStreamRef.current) {
      const videoStream = canvas.captureStream(settingsRef.current.fps);
      const { dest } = ensureAudioPipeline();
      const combined = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...dest.stream.getAudioTracks()
      ]);
      outputStreamRef.current = combined;
    }
    return outputStreamRef.current;
  }, [ensureAudioPipeline]);

  const startRecording = useCallback(() => {
    const stream = getOutputStream();
    if (!stream) return;

    const mimeType = pickRecorderMimeType();
    recordedChunksRef.current = [];
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 6_000_000
    });

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        recordedChunksRef.current.push(e.data);
      }
    };

    recorder.onstop = () => {
      const blob = new Blob(recordedChunksRef.current, { type: mimeType });
      const url = URL.createObjectURL(blob);
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const durationSec = Math.max(1, Math.floor((Date.now() - recordingStartRef.current) / 1000));
      const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const clipPrefix =
        teamARef.current && teamBRef.current
          ? `${teamARef.current.shortName}-vs-${teamBRef.current.shortName}`
          : 'cricket-cam';
      const clip: RecordedClip = {
        id: `clip-${Date.now()}`,
        name: `${clipPrefix}-${ts.replace(/:/g, '-')}.${ext}`,
        url,
        blob,
        sizeBytes: blob.size,
        durationSec,
        createdAt: ts,
        mimeType
      };
      setClips((prev) => [clip, ...prev]);
      setIsRecording(false);
      setRecordingSeconds(0);
    };

    recordingStartRef.current = Date.now();
    recorderRef.current = recorder;
    recorder.start(1000);
    setIsRecording(true);
    setRecordingSeconds(0);
  }, [getOutputStream]);

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  }, []);

  const deleteClip = useCallback((id: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((c) => c.id !== id);
    });
  }, []);

  const triggerSfx = useCallback(
    (cue: SoundCue) => {
      const { ctx, dest } = ensureAudioPipeline();
      playBroadcastSfx(cue, ctx, dest);
    },
    [ensureAudioPipeline]
  );

  const captureVirtualBallClip = useCallback(
    (meta: {
      ballCode: string;
      inningsNumber: 1 | 2;
      label: string;
      batterName: string;
      bowlerName: string;
      isNoBall: boolean;
    }) => {
      const frames = frameRingRef.current.slice();
      const clip: VirtualBallClip = {
        id: `bclip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ballCode: meta.ballCode,
        inningsNumber: meta.inningsNumber,
        label: meta.label,
        batterName: meta.batterName,
        bowlerName: meta.bowlerName,
        isNoBall: meta.isNoBall,
        capturedAt: Date.now(),
        frameRate: 12,
        frames
      };
      setBallClips((prev) => [clip, ...prev].slice(0, 18));
    },
    []
  );

  const removeLastVirtualBallClip = useCallback(() => {
    setBallClips((prev) => prev.slice(1));
  }, []);

  return {
    canvasRef,
    settings,
    setSettings,
    videoDevices,
    audioDevices,
    cameraError,
    cameraReady,
    audioLevel,
    isRecording,
    recordingSeconds,
    clips,
    ballClips,
    scoreboardBoundsRef,
    startCamera,
    startScreenShare,
    loadVideoFile,
    useDemoMode,
    startRecording,
    stopRecording,
    deleteClip,
    captureVirtualBallClip,
    removeLastVirtualBallClip,
    getOutputStream,
    triggerSfx
  };
}
