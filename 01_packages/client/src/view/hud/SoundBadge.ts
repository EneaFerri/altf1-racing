import './hud.css';

/** How long the badge stands out after the sound is switched, and at the race's start (ms). */
const HIGHLIGHT_MS = 2500;

/**
 * A small badge at the bottom centre while racing (A.1, 01_docs/audio.md): `M · SOUND ON` or
 * `M · SOUND OFF`, so the key is never a secret. Faint, lit up for a moment at the start and each
 * time M switches it.
 */
export class SoundBadge {
  private readonly root = document.createElement('div');
  private timer = 0;

  constructor(on: boolean) {
    this.root.className = 'sound-badge';
    document.body.appendChild(this.root);
    this.show(on);
  }

  /** Shows the sound's state, lit up for a moment. */
  show(on: boolean): void {
    this.root.textContent = `M · SOUND ${on ? 'ON' : 'OFF'}`;
    this.root.classList.toggle('sound-badge-off', !on);
    this.root.classList.add('sound-badge-lit');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(
      () => this.root.classList.remove('sound-badge-lit'),
      HIGHLIGHT_MS,
    );
  }
}
