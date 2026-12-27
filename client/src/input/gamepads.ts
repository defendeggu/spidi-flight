import { PadSlots } from './padSlots';

const slots = new PadSlots();

/**
 * Real gamepads, each at its fixed place (null: gone at the moment). Skips sensor-only devices such as the
 * "Motion Sensors" node the Linux hid-sony driver creates for PS3/PS4 pads.
 */
export function gamepads(): (Gamepad | null)[] {
  try {
    const list = navigator.getGamepads?.() ?? [];
    return slots.update(list.filter((p): p is Gamepad => !!p && p.connected && p.buttons.length >= 8 && !/motion sensors/i.test(p.id)));
  } catch {
    return [];
  }
}
