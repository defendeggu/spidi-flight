import { expect, it } from 'vitest';
import { loadTestField } from '../../../shared/src/terrain/testField';
import { surveyRoute, SURVEY_SPEED } from './surveyRoute';
import { SurveyStats } from './surveyStats';

it('survey route: clear of the ground, about four minutes', () => {
  const { field } = loadTestField(1), length = surveyRoute.getLength();
  expect(length / SURVEY_SPEED).toBeGreaterThan(150);
  expect(length / SURVEY_SPEED).toBeLessThan(300);
  let low = Infinity, where = '';
  for (let i = 0; i <= 2000; i++) {
    const p = surveyRoute.getPointAt(i / 2000), h = p.y - field.heightAt(p.x, p.z);
    if (h < low) [low, where] = [h, p.toArray().map(Math.round).join(' ')];
  }
  expect(low, where).toBeGreaterThan(40);
});

it('survey numbers', () => {
  const s = new SurveyStats();
  for (let i = 0; i < 99; i++) s.add(10, 2, 1000, 50, 0, true);
  s.add(110, 2, 3000, 40, 3, false);
  const r = s.result();
  expect(r.fps).toBeCloseTo(90.9, 1);
  expect([r.longest, r.over50, r.low, s.triangles, s.calls, s.missing]).toEqual([110, 1, 1000 / 110, 3000, 50, 1]);
});
