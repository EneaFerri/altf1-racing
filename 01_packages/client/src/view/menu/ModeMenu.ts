import { setSoundOn, soundLabel, soundOn } from '../../audio/soundSettings';
import { ListMenu, type ListMenuItem } from './ListMenu';
import {
  currentQuality,
  otherQuality,
  QUALITY_NAMES,
  setGraphicsQuality,
  type GraphicsQuality,
} from '../quality';

export type GameMode = 'singleplayer' | 'multiplayer';

type Choice = GameMode | 'graphics' | 'sound';

/** The menu's rows that switch in place. */
const GRAPHICS_ROW = 2;
const SOUND_ROW = 3;

/** The graphics row: Enter switches High and Balanced (01_docs/architecture.md#graphics-quality). */
const graphicsItem = (quality: GraphicsQuality): ListMenuItem<Choice> => ({
  name: 'Graphics',
  detail: QUALITY_NAMES[quality],
  value: 'graphics',
});

/** The sound row: Enter switches it on and off; the device sets the loudness (01_docs/audio.md). */
const soundItem = (on: boolean): ListMenuItem<Choice> => ({
  name: 'Sound',
  detail: soundLabel(on),
  value: 'sound',
});

/**
 * Start screen: Singleplayer or Multiplayer (the two modes never mix, 01_docs/multiplayer.md), the
 * graphics quality and the sound on or off.
 */
export class ModeMenu {
  private readonly menu = new ListMenu<Choice>({
    label: 'MODE',
    items: [
      { name: 'Singleplayer', detail: 'tracks · bot', value: 'singleplayer' },
      { name: 'Multiplayer', detail: 'online lobby', value: 'multiplayer' },
      graphicsItem(currentQuality()),
      soundItem(soundOn()),
    ],
    hint: 'W/S · Enter',
  });

  /** Shows the menu and resolves with the chosen mode (the graphics and sound rows switch in place). */
  async choose(): Promise<GameMode> {
    for (;;) {
      const choice = await this.menu.choose();
      if (choice === 'graphics') {
        const quality = otherQuality(currentQuality());
        setGraphicsQuality(quality);
        this.menu.setItem(GRAPHICS_ROW, graphicsItem(quality));
      } else if (choice === 'sound') {
        const on = !soundOn();
        setSoundOn(on);
        this.menu.setItem(SOUND_ROW, soundItem(on));
      } else return choice;
    }
  }
}
