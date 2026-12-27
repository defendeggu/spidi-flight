import { describe, expect, it } from 'vitest';
import { thin } from './cluster';

describe('coarse copy', () => {
  /** flat n × n grid over 10 m, red, twice: once a little higher */
  const n = 20, position: number[] = [], color: number[] = [], index: number[] = [];
  for (const y of [0, 0.05]) {
    const first = position.length / 3;
    for (let i = 0; i <= n; i++) for (let k = 0; k <= n; k++) {
      position.push((i / n) * 10, y, (k / n) * 10);
      color.push(1, 0, 0);
      if (i < n && k < n) { const a = first + i * (n + 1) + k; index.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
    }
  }
  const t = thin(position, color, index, 2);

  it('needs far fewer triangles and drops doubled ones', () => {
    expect(t.position.length / 9).toBeGreaterThan(20);
    expect(t.position.length / 9).toBeLessThanOrEqual(80);
  });
  it('keeps size and colour', () => {
    const xs = [...t.position].filter((_, i) => i % 3 === 0);
    expect(Math.min(...xs)).toBeLessThan(1);
    expect(Math.max(...xs)).toBeGreaterThan(9);
    expect([...t.color].every((c, i) => Math.abs(c - (i % 3 ? 0 : 1)) < 1e-6)).toBe(true);
  });
});
