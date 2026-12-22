# WeChat Mini Program Adapter (`src/adapters/weapp`)

`src/core/` is written in pure TypeScript with **zero** browser/DOM globals (`window`, `document`, `navigator`, `HTMLElement`, `AudioContext`, etc.).

To port **「脆皮捏捏乐」 (Crispitter)** to a WeChat Mini Program:

1. **Simulation Core**: Import `CrispitterEngine` directly from `src/core/` with zero modifications.
2. **Canvas 2D Renderer**: Acquire the `<canvas type="2d">` node via `wx.createSelectorQuery()` and `wx.createOffscreenCanvas({ type: '2d' })` for the crisp shell mask layer (`destination-out` is supported natively on WeChat Canvas 2D).
3. **Touch Input**: Forward WXML `bindtouchstart`, `bindtouchmove`, and `bindtouchend` events (converted into normalized local coordinates) directly to `engine.onPointerDown`, `engine.onPointerMove`, and `engine.onPointerUp`.
4. **3-Track ASMR Audio**: Implement `IAudioEngine` using `wx.createWebAudioContext()` (same node graph as `WebAudioEngine`) or pooled `wx.createInnerAudioContext()`.
5. **Haptics**: Implement `IHapticsAdapter` using `wx.vibrateShort({ type })`.
