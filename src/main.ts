import './styles.css';
import { Canvas2DRenderer } from './adapters/web/Canvas2DRenderer';
import { StageTransform } from './adapters/web/StageTransform';
import { WebAudioEngine } from './adapters/web/WebAudioEngine';
import { WebHapticsAdapter } from './adapters/web/WebHapticsAdapter';
import { WebInputAdapter } from './adapters/web/WebInputAdapter';
import { CrispitterEngine } from './core/CrispitterEngine';
import type { AudioMode, PresetId } from './core/types';

const AUDIO_MODE_UI: Record<AudioMode, { icon: string; label: string }> = {
  real: { icon: '🎧', label: '真实 ASMR' },
  extra_crisp: { icon: '🔊', label: '清脆加强' },
  mute: { icon: '🔇', label: '静音' },
};

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const stageFrame = document.querySelector('.stage-frame') as HTMLElement | null;
  if (!canvas || !stageFrame) return;

  const hudBadge = document.getElementById('hud-badge')!;
  const hudName = document.getElementById('hud-name')!;
  const hudSubtitle = document.getElementById('hud-subtitle')!;
  const hudBreakage = document.getElementById('hud-breakage')!;
  const hudProgressFill = document.getElementById('hud-progress-fill')!;
  const hudCracks = document.getElementById('hud-cracks')!;
  const playHint = document.getElementById('play-hint')!;

  const presetDrawer = document.getElementById('preset-drawer') as HTMLElement;
  const presetList = document.getElementById('preset-list') as HTMLElement;

  const btnSwitch = document.getElementById('btn-switch') as HTMLButtonElement;
  const btnSweep = document.getElementById('btn-sweep') as HTMLButtonElement;
  const btnRestore = document.getElementById('btn-restore') as HTMLButtonElement;
  const btnAudio = document.getElementById('btn-audio') as HTMLButtonElement;
  const audioIcon = document.getElementById('audio-icon')!;
  const audioLabel = document.getElementById('audio-label')!;

  // Wire core engine with Web adapters
  const transform = new StageTransform();
  const audioEngine = new WebAudioEngine();
  const haptics = new WebHapticsAdapter();
  const engine = new CrispitterEngine({
    initialPreset: 'tanghulu',
    audioEngine,
    haptics,
  });
  const renderer = new Canvas2DRenderer(canvas, transform);
  const input = new WebInputAdapter(canvas, engine, transform);
  input.attach();

  // Build preset selector chips
  const presetButtons = new Map<PresetId, HTMLButtonElement>();
  for (const preset of engine.getPresets()) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'preset-chip';
    chip.dataset.presetId = preset.id;
    chip.innerHTML = `<span class="preset-chip-emoji">${preset.badge}</span><span class="preset-chip-name">${preset.name}</span>`;
    chip.addEventListener('click', () => {
      audioEngine.unlock();
      engine.selectPreset(preset.id);
      closeDrawer();
      syncHud(true);
    });
    presetList.appendChild(chip);
    presetButtons.set(preset.id, chip);
  }

  function closeDrawer(): void {
    presetDrawer.hidden = true;
    btnSwitch.classList.remove('is-open');
  }

  function toggleDrawer(): void {
    audioEngine.unlock();
    const willOpen = presetDrawer.hidden;
    presetDrawer.hidden = !willOpen;
    btnSwitch.classList.toggle('is-open', willOpen);
  }

  btnSwitch.addEventListener('click', toggleDrawer);

  btnSweep.addEventListener('click', () => {
    audioEngine.unlock();
    closeDrawer();
    engine.sweepTray();
  });

  btnRestore.addEventListener('click', () => {
    audioEngine.unlock();
    closeDrawer();
    engine.restoreShell();
    syncHud(true);
  });

  btnAudio.addEventListener('click', () => {
    audioEngine.unlock();
    engine.cycleAudioMode();
    syncHud(true);
  });

  // Close preset drawer when user touches the canvas to play
  canvas.addEventListener('pointerdown', () => {
    if (!presetDrawer.hidden) closeDrawer();
  });

  // Responsive resize
  function handleResize(): void {
    const rect = stageFrame!.getBoundingClientRect();
    renderer.resize(rect.width, rect.height, window.devicePixelRatio || 1);
    const bounds = transform.getTrayHalfBounds();
    engine.setTrayBounds(bounds.halfWidth, bounds.halfHeight);
  }

  handleResize();
  window.addEventListener('resize', handleResize);

  // Sync HUD only when values actually change
  let lastPresetId: PresetId | null = null;
  let lastBreakage = -1;
  let lastCracks = -1;
  let lastAudioMode: AudioMode | null = null;
  let hintHidden = false;

  function syncHud(force = false): void {
    const snap = engine.getSnapshot();
    const { preset, stats } = snap;

    if (force || preset.id !== lastPresetId) {
      lastPresetId = preset.id;
      hudBadge.textContent = preset.badge;
      hudName.textContent = preset.name;
      hudSubtitle.textContent = preset.subtitle;
      document.documentElement.style.setProperty(
        '--accent',
        preset.visual.accentColor,
      );
      presetButtons.forEach((btn, id) => {
        btn.classList.toggle('is-active', id === preset.id);
      });
    }

    if (force || stats.breakagePercent !== lastBreakage) {
      lastBreakage = stats.breakagePercent;
      hudBreakage.textContent = `${stats.breakagePercent}%`;
      hudProgressFill.style.width = `${stats.breakagePercent}%`;
    }

    if (force || stats.crackCount !== lastCracks) {
      lastCracks = stats.crackCount;
      hudCracks.textContent = String(stats.crackCount);
    }

    if (force || stats.audioMode !== lastAudioMode) {
      lastAudioMode = stats.audioMode;
      const ui = AUDIO_MODE_UI[stats.audioMode];
      audioIcon.textContent = ui.icon;
      audioLabel.textContent = ui.label;
    }

    if (!hintHidden && snap.hasInteracted) {
      hintHidden = true;
      playHint.classList.add('is-hidden');
    }
  }

  syncHud(true);

  // Expose lightweight debug handle for automated verification
  (window as unknown as { __crispitter?: CrispitterEngine }).__crispitter = engine;

  // Main 60fps simulation & render loop
  let lastTime = performance.now();
  function frame(now: number): void {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    engine.step(dt);
    renderer.render(engine.getSnapshot());
    syncHud(false);

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

bootstrap();
