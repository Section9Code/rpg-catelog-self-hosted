import { formatLabel } from './labels';

describe('formatLabel', () => {
  it('replaces every underscore and capitalises words', () => {
    expect(formatLabel('wilderness_exploration')).toBe('Wilderness Exploration');
    expect(formatLabel('lawful_neutral_x')).toBe('Lawful Neutral X');
  });
});
