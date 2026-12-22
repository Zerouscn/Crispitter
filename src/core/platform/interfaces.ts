import type { AudioMode, AudioProfile, GameSnapshot, PresetId } from '../types';

export interface CrackSoundParams {
  presetId: PresetId;
  profile: AudioProfile;
  variantIndex: number;
  detuneCents: number;
  intensity: number;
  mode: AudioMode;
}

export interface CrumbSoundParams {
  presetId: PresetId;
  profile: AudioProfile;
  intensity: number;
  isSweep: boolean;
  mode: AudioMode;
}

export interface SquishSoundParams {
  presetId: PresetId;
  profile: AudioProfile;
  intensity: number;
  velocity: number;
  mode: AudioMode;
}

/**
 * Platform-agnostic 3-track ASMR audio engine contract.
 * Implemented on Web via Web Audio API, and on WeChat Mini Program via
 * wx.createWebAudioContext / wx.createInnerAudioContext.
 */
export interface IAudioEngine {
  /** Must be called on first user gesture to unlock audio hardware */
  unlock(): void;
  /** Preload or synthesize buffers for a given preset */
  preparePreset(presetId: PresetId, profile: AudioProfile): void;
  /** Track A: Crisp shell crack burst */
  playCrack(params: CrackSoundParams): void;
  /** Track B: Granular crumb bounce or tray sweep */
  playCrumb(params: CrumbSoundParams): void;
  /** Track C: Continuous filtered filling squish modulation */
  updateSquish(params: SquishSoundParams): void;
  /** Short pleasant sound when recoating/restoring the crispy shell */
  playRestore(mode: AudioMode): void;
  /** Release audio resources */
  dispose(): void;
}

export type HapticStyle = 'light' | 'medium' | 'heavy' | 'sweep';

/**
 * Platform-agnostic haptic feedback contract.
 * Web: vibration API adapter (graceful no-op fallback).
 * WeChat Mini Program: wx.vibrateShort.
 */
export interface IHapticsAdapter {
  trigger(style: HapticStyle): void;
}

/**
 * Platform-agnostic renderer contract.
 */
export interface IRenderer {
  resize(width: number, height: number, dpr: number): void;
  render(snapshot: GameSnapshot): void;
  dispose(): void;
}

/**
 * Platform-agnostic input adapter contract.
 */
export interface IInputAdapter {
  attach(): void;
  detach(): void;
}
