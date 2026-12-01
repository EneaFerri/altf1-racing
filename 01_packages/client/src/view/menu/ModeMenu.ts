import { ListMenu, type ListMenuItem } from './ListMenu';
import {
  currentQuality,
  otherQuality,
  QUALITY_NAMES,
  setGraphicsQuality,
  type GraphicsQuality,
} from '../quality';

export type GameMode = 'singleplayer' | 'multiplayer';

type Choice = GameMode | 'graphics';

/** The graphics row: Enter switches High and Balanced (01_docs/architecture.md#graphics-quality). */
const graphicsItem = (quality: GraphicsQuality): ListMenuItem<Choice> => ({
  name: 'Graphics',
  detail: QUALITY_NAMES[quality],
  value: 'graphics',
});

/**
 * Start screen: Singleplayer or Multiplayer (the two modes never mix, 01_docs/multiplayer.md), and
 * the graphics quality.
 */
export class ModeMenu {
  private readonly menu = new ListMenu<Choice>({
    label: 'MODE',
    items: [
      { name: 'Singleplayer', detail: 'tracks · bot', value: 'singleplayer' },
      { name: 'Multiplayer', detail: 'online lobby', value: 'multiplayer' },
      graphicsItem(currentQuality()),
    ],
    hint: 'W/S · Enter',
  });

  /** Shows the menu and resolves with the chosen mode (the graphics row switches in place). */
  async choose(): Promise<GameMode> {
    for (;;) {
      const choice = await this.menu.choose();
      if (choice !== 'graphics') return choice;
      const quality = otherQuality(currentQuality());
      setGraphicsQuality(quality);
      this.menu.setItem(2, graphicsItem(quality));
    }
  }
}
