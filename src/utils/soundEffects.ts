export type SoundCue = 'whistle' | 'horn' | 'buzzer' | 'chime';

export function playBroadcastSfx(
  cue: SoundCue,
  audioCtx: AudioContext | null,
  destinationNode: MediaStreamAudioDestinationNode | null
) {
  const ctx = audioCtx || new AudioContext();
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.35, now);
  master.connect(ctx.destination);
  if (destinationNode) {
    master.connect(destinationNode);
  }

  if (cue === 'whistle') {
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2850, now);
    lfo.frequency.setValueAtTime(38, now);
    lfoGain.gain.setValueAtTime(120, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.01, now);
    env.gain.exponentialRampToValueAtTime(0.6, now + 0.04);
    env.gain.setValueAtTime(0.55, now + 0.35);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

    osc.connect(env);
    env.connect(master);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.58);
    lfo.stop(now + 0.58);
  } else if (cue === 'horn') {
    [220, 277.18, 329.63].forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.01, now);
      env.gain.exponentialRampToValueAtTime(0.28, now + 0.08);
      env.gain.setValueAtTime(0.26, now + 0.75);
      env.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
      osc.connect(env);
      env.connect(master);
      osc.start(now);
      osc.stop(now + 1.1);
    });
  } else if (cue === 'buzzer') {
    [130, 136].forEach((freq) => {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.22, now);
      env.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
      osc.connect(env);
      env.connect(master);
      osc.start(now);
      osc.stop(now + 0.78);
    });
  } else if (cue === 'chime') {
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + i * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.3, t);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(env);
      env.connect(master);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }
}
