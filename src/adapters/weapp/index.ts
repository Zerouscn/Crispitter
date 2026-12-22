import type {
  CrackSoundParams,
  CrumbSoundParams,
  HapticStyle,
  IAudioEngine,
  IHapticsAdapter,
  SquishSoundParams,
} from '../../core/platform/interfaces';
import type { AudioMode, AudioProfile, PresetId } from '../../core/types';

/**
 * Minimal WeChat Mini Program adapter contracts.
 * Because `src/core/` has zero DOM/browser dependencies, migrating Crispitter
 * to WeChat Mini Program only requires filling in these platform bindings:
 *   - Audio: wx.createWebAudioContext() or pooled wx.createInnerAudioContext()
 *   - Haptics: wx.vibrateShort({ type: 'light' | 'medium' | 'heavy' })
 *   - Canvas: <canvas type="2d"> via wx.createSelectorQuery()
 *   - Input: bindtouchstart / bindtouchmove / bindtouchend -> engine.onPointer*
 */
export class WeappHapticsAdapter implements IHapticsAdapter {
  trigger(_style: HapticStyle): void {
    // Example WeChat Mini Program implementation:
    // wx.vibrateShort({ type: style === 'heavy' ? 'heavy' : style === 'medium' ? 'medium' : 'light' });
  }
}

export class WeappAudioEngine implements IAudioEngine {
  unlock(): void {
    // wx.createWebAudioContext() resumes automatically on touch interaction.
  }

  preparePreset(_presetId: PresetId, _profile: AudioProfile): void {
    // Pre-generate or decode AudioBuffers via wx.createWebAudioContext().
  }

  playCrack(_params: CrackSoundParams): void {
    // Trigger Track A crisp crack buffer on WebAudioContext.
  }

  playCrumb(_params: CrumbSoundParams): void {
    // Trigger Track B granular crumb bounce / sweep sound.
  }

  updateSquish(_params: SquishSoundParams): void {
    // Modulate Track C filtered noise node gain & cutoff frequency.
  }

  playRestore(_mode: AudioMode): void {
    // Play recoat/restore chime.
  }

  dispose(): void {
    // Close WebAudioContext.
  }
}
