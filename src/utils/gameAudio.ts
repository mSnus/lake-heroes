import { getSettings } from './settingsStore';
import { isHeadlessRun } from './headlessStore';

export type Music = 'map' | 'event' | 'battle';

// Start and duration in seconds in the mono effects.wav bank. Each cue has
// a silence guard so resampling on different devices cannot bleed into the next.
const cues = {
  ding: [0.0, 0.72],
  stepA: [0.82, 0.44],
  stepB: [1.36, 0.44],
  hoovesA: [1.9, 0.42],
  hoovesB: [2.42, 0.42],
  rumble: [2.94, 0.81],
  clash: [3.85, 0.63],
  hens: [4.58, 1.29],
  cow: [5.97, 1.7],
  sheep: [7.77, 1.14],
  pigs: [9.01, 1.15],
  splash: [10.26, 1.32],
  rustle: [11.68, 1.72],
  snip: [13.5, 0.46],
  saw: [14.06, 1.78],
  anvil: [15.94, 0.7],
  thud: [16.74, 0.48],
} as const;

export type Cue = keyof typeof cues;
const base = 'assets/audio/';
let context: AudioContext | undefined;
let musicBus: GainNode;
let effectsBus: GainNode;
let effects: Promise<AudioBuffer> | undefined;
let requested: Music = 'map';
let playing: { track: Music; source: AudioBufferSourceNode; fade: GainNode } | undefined;
let pending: AbortController | undefined;
const offsets: Partial<Record<Music, number>> = {};
let started = 0;

async function decode(ctx: BaseAudioContext, file: string, signal?: AbortSignal) {
  const response = await fetch(base + file, { signal });
  if (!response.ok) throw new Error(`Audio ${file}: ${response.status}`);
  return ctx.decodeAudioData(await response.arrayBuffer());
}

// Keep only the active score decoded on mobile. Let the previous loop play
// until its replacement is ready, then overlap the two briefly.
async function switchTrack() {
  const ctx = context;
  if (!ctx || pending || playing?.track === requested || !getSettings().musicVolume) return;
  const track = requested;
  const job = new AbortController();
  pending = job;
  try {
    const buffer = await decode(ctx, track + '.mp3', job.signal);
    if (job.signal.aborted || ctx !== context || requested !== track) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const fade = ctx.createGain();
    source.connect(fade).connect(musicBus);
    fade.gain.setValueAtTime(0, now);
    fade.gain.linearRampToValueAtTime(1, now + 0.35);
    const offset = (offsets[track] ?? 0) % buffer.duration;
    source.start(now, offset);
    if (playing) {
      const previous = playing;
      offsets[previous.track] = (now - started) % previous.source.buffer!.duration;
      const gain = previous.fade.gain;
      const level = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(level, now);
      gain.linearRampToValueAtTime(0, now + 0.35);
      previous.source.stop(now + 0.36);
    }

    started = now - offset;
    playing = { track, source, fade };
  } catch (error) {
    if (!job.signal.aborted) console.warn('Could not load music', error);
  } finally {
    if (pending === job) pending = undefined;
  }
}

export function setMusic(track: Music) {
  if (requested === track) return;
  pending?.abort();
  pending = undefined;
  requested = track;
  void switchTrack();
}

export function updateVolumes() {
  if (!context) return;
  const { musicVolume, effectsVolume } = getSettings();
  musicBus.gain.setTargetAtTime(musicVolume / 100, context.currentTime, 0.015);
  // Apply even while the effects bus has no connected sources.
  effectsBus.gain.value = effectsVolume / 100;
  if (musicVolume) void switchTrack();
}

function loadEffects(ctx: BaseAudioContext) {
  if (!effects) {
    const loading = decode(ctx, 'effects.wav');
    effects = loading;
    loading.catch(() => {
      if (effects === loading) effects = undefined;
    });
  }

  return effects;
}

function unlock() {
  if (document.hidden || !window.AudioContext) return;
  if (!context) {
    try {
      const ctx = new AudioContext();
      musicBus = ctx.createGain();
      effectsBus = ctx.createGain();
      musicBus.gain.value = getSettings().musicVolume / 100;
      effectsBus.gain.value = getSettings().effectsVolume / 100;
      musicBus.connect(ctx.destination);
      effectsBus.connect(ctx.destination);
      context = ctx;
    } catch {
      return; // Audio may be disabled in an embedded browser.
    }
  }

  if (context.state !== 'running') void context.resume().catch(() => {});
  if (getSettings().effectsVolume) void loadEffects(context);
  void switchTrack();
}

// Called by the app once. The first real interaction unlocks audio on mobile.
export function installAudio() {
  // Decode the short effects bank while the start screen is open. An
  // offline decoder needs no playback permission and creates no speakers.
  if (!effects && getSettings().effectsVolume && window.OfflineAudioContext) {
    try {
      void loadEffects(new OfflineAudioContext(1, 1, 24000));
    } catch {
      // The first user gesture can still decode it with the live context.
    }
  }

  const gestures = ['pointerdown', 'touchend', 'keydown', 'click'];
  const pause = () => {
    if (context) void context.suspend().catch(() => {});
  };

  const visibility = () => {
    if (document.hidden) pause();
    else if (context) unlock();
  };

  gestures.forEach((type) => window.addEventListener(type, unlock, true));
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', pause);
  window.addEventListener('pageshow', visibility);
  return () => {
    gestures.forEach((type) => window.removeEventListener(type, unlock, true));
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('pagehide', pause);
    window.removeEventListener('pageshow', visibility);
    pending?.abort();
    pending = undefined;
    if (context) void context.close().catch(() => {});
    context = undefined;
    playing = undefined;
  };
}

// A fight may temporarily cover the destination. Keep the six-second
// cadence through screen changes without replaying the arrival on return.
export function playTileCue(cue: Cue) {
  if (requested !== 'battle') playCue(cue);
}

export function playCue(cue: Cue, delay = 0, rate = 1) {
  const ctx = context;
  if (!ctx || isHeadlessRun() || document.hidden || !getSettings().effectsVolume) return;
  const when = ctx.currentTime + delay;
  void loadEffects(ctx)
    .then((bank) => {
      // Drop stale effects after a slow download instead of replaying a backlog.
      if (
        ctx !== context ||
        document.hidden ||
        !getSettings().effectsVolume ||
        ctx.currentTime - when > (cue === 'ding' ? 1.5 : 0.4)
      )
        return;
      const source = ctx.createBufferSource();
      source.buffer = bank;
      source.playbackRate.value = rate;
      source.connect(effectsBus);
      const [offset, duration] = cues[cue];
      source.start(Math.max(when, ctx.currentTime), offset, duration);
    })
    .catch(() => {});
}
