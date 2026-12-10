import { label } from './practice-label';

describe('practice label', () => {
  it('F0.AC20 label("a") returns "[a]"', () => {
    expect(label('a')).toBe('[a]');
  });
});
