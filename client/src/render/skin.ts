import { setSkinStyle } from '../kit/skin';
import { lowGraphics } from '../renderer';

/** Paintwork, windows and small parts of the Spidi Kit at the graphics level of this game. The models import them from here. */
setSkinStyle({ low: lowGraphics, picture: lowGraphics ? 1024 : 2048, beacon: 0xff3020 });

export * from '../kit/skin';
