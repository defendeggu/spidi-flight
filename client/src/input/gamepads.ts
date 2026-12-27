/** Connected gamepads by slot (missing ones are null). */
export function gamepads(): (Gamepad | null)[] {
  try {
    return [...(navigator.getGamepads?.() ?? [])];
  } catch {
    return [];
  }
}
