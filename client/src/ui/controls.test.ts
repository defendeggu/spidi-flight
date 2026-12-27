import { describe, expect, it } from 'vitest';
import { ACTIONS, KEYS } from '../input/input';
import { controlsTable, keyName, ROWS } from './controls';

describe('menu «Steuerung»', () => {
  it('shows every key of the game except the one for tuning', () => {
    const shown = new Set(ROWS.flatMap((r) => r[2]));
    for (const [name, codes] of [...Object.entries(KEYS), ...Object.entries(ACTIONS)]) if (name !== 'debug') expect(shown.has(codes), name).toBe(true);
  });
  it('names keys as on a Swiss keyboard, or as the browser knows them', () => {
    expect(keyName('KeyZ')).toBe('Y');
    expect(keyName('Slash')).toBe('-');
    expect(keyName('Digit1')).toBe('1');
    expect(keyName('KeyZ', new Map([['KeyZ', 'z']]))).toBe('Z');
    expect(keyName('Space', new Map([['Space', ' ']]))).toBe('Leertaste');
  });
  it('marks the column of the connected pad and escapes its name', () => {
    const page = String(controlsTable([{ id: '<b>Pad</b>', ps: true }], false));
    expect(page).toContain('<th class="own">PlayStation');
    expect(page).toContain('<th class="">Xbox');
    expect(page).not.toContain('<b>Pad');
  });
});
