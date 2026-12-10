import { greet } from './practice-greet';

describe('practice greet', () => {
  it('F0.AC1 greet("Ana") returns "Hello, Ana!"', () => {
    expect(greet('Ana')).toBe('Hello, Ana!');
  });
});
