# 脆皮捏捏乐 · Crispitter (Mobile H5 MVP)

一款主打**「酥脆破壳 + 软糯回弹 + 3 轨 ASMR 音效 + 桌面扫碎屑」**的移动端 H5 脆皮零食解压模拟器。采用严格的**核心层与平台层解耦架构**，无需修改 `src/core/` 即可无缝迁移至微信小程序。

## 核心特性

- **5 款内置高质感程序化脆皮零食**：
  - 🍓 **冰糖草莓**（琉璃脆糖壳 · 爆汁鲜草莓）
  - 🥐 **酥皮菠萝包**（金黄格子酥皮 · 蓬松奶香面包）
  - 🍫 **脆皮巧克雪糕**（厚脆坚果黑巧 · 丝滑香草牛乳）
  - 🍗 **脆皮炸鸡腿**（咔滋鳞片炸衣 · 鲜嫩弹牙鸡肉）
  - 🍮 **焦糖烤布丁**（炙烤焦糖薄脆 · 抖弹香草布丁）
- **软体网格物理 (`SoftBodyMesh`)**：弹簧-质点网格形变，按零食独立配置刚度 `k` 与阻尼 `c`。
- **脆壳不可逆破损模型 (`CrispShellModel`)**：局部应力累积 → 预裂纹 → 不可逆碎裂露出内馅，配合离屏 Canvas `destination-out` 遮罩、立体断面高光与内阴影，直到点击「重新裹粉」复原。
- **2.5D 碎屑粒子对象池 (`CrumbPool`)**：破壳抛物线弹射、落地弹跳、静止散落桌面，支持在空白桌面划动扫除或一键「扫净桌面」。
- **3 轨程序化 ASMR 音频 (`AudioScheduler` + `WebAudioEngine`)**：
  - Track A（清脆破壳）：多变体程序合成裂壳音效 + 随机音高微调 + 并发上限与频率限流
  - Track B（碎屑散落）：落地弹跳与桌面清扫颗粒微声
  - Track C（内馅揉捏）：随软体形变实时调制的滤波揉捏声
  - 支持 **真实 ASMR / 清脆加强 / 静音** 三档切换

## 分层架构（支持无缝迁移微信小程序）

```text
src/
├── core/                      # 纯 TypeScript 核心层（零 DOM/浏览器依赖）
│   ├── physics/SoftBodyMesh.ts
│   ├── shell/CrispShellModel.ts
│   ├── particles/CrumbPool.ts
│   ├── audio/AudioScheduler.ts
│   ├── presets/presets.ts
│   ├── platform/interfaces.ts # IAudioEngine / IHapticsAdapter / IRenderer / IInputAdapter
│   └── CrispitterEngine.ts
└── adapters/
    ├── web/                   # H5 Web 适配层（Canvas 2D / Web Audio / PointerEvent / Vibrate）
    └── weapp/                 # 微信小程序适配契约与迁移指南
```

## 快速开始

```bash
npm install
npm run dev       # 本地开发
npm test          # 运行核心层单元测试（Vitest）
npm run typecheck # TypeScript 类型检查
npm run build     # 生产构建
```
