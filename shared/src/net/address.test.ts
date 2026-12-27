import { expect, it } from 'vitest';
import { parseServerAddress } from './address';

it('address of the own server', () => {
  const at = (t: string) => parseServerAddress(t, 8093);
  expect(at(' 192.168.1.20 ')).toBe('http://192.168.1.20:8093');
  expect(at('spidi.local:80')).toBe('http://spidi.local');
  expect(at('https://flug.example/')).toBe('https://flug.example');
  for (const bad of ['', 'javascript:alert(1)', 'http://a@b', 'a b', '1.2.3.4:99999', 'http://x/pfad']) expect(at(bad), bad).toBeNull();
});
