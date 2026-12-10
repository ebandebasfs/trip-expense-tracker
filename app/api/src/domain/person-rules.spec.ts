import { checkPersonName, normalizePersonName, personNameKey, PERSON_NAME_MAX_LENGTH } from './person-rules';

describe('person rules', () => {
  describe('name normalization', () => {
    it('F3.AC2 trims leading and trailing spaces from the saved name', () => {
      expect(normalizePersonName('  Sam  ')).toBe('Sam');
    });

    it('F3.AC2 keeps spaces inside the name', () => {
      expect(normalizePersonName('  Ana Maria  ')).toBe('Ana Maria');
    });
  });

  describe('name checks', () => {
    const repeat = (char: string, count: number) => char.repeat(count);

    it('F3.AC3 rejects an empty name with name_required', () => {
      expect(checkPersonName('')).toBe('name_required');
    });

    it('F3.AC3 rejects a name made only of spaces with name_required', () => {
      expect(checkPersonName('     ')).toBe('name_required');
    });

    it('F3.AC3 accepts a one-character name', () => {
      expect(checkPersonName('A')).toBeNull();
    });

    it('F3.AC4 accepts a name of exactly 100 characters', () => {
      expect(PERSON_NAME_MAX_LENGTH).toBe(100);
      expect(checkPersonName(repeat('a', 100))).toBeNull();
    });

    it('F3.AC4 rejects a name of 101 characters with name_too_long', () => {
      expect(checkPersonName(repeat('a', 101))).toBe('name_too_long');
    });

    it('F3.AC4 counts 100 characters, not bytes, for a name of accented letters', () => {
      expect(checkPersonName(repeat('é', 100))).toBeNull();
      expect(checkPersonName(repeat('é', 101))).toBe('name_too_long');
    });

    it('F3.AC4 counts a 100-code-point name with emoji as valid', () => {
      expect(checkPersonName(repeat('😀', 100))).toBeNull();
      expect(checkPersonName(repeat('😀', 101))).toBe('name_too_long');
    });

    it('F3.AC4 trims spaces before counting, so padding does not cause a too-long error', () => {
      expect(checkPersonName(`  ${repeat('a', 100)}  `)).toBeNull();
    });
  });

  describe('duplicate key', () => {
    it('F3.AC2 returns the trimmed name in lower case', () => {
      expect(personNameKey('  Sam  ')).toBe('sam');
    });

    it('F3.AC2 gives the same key for names that differ only in letter case', () => {
      expect(personNameKey('Sam')).toBe(personNameKey('sam'));
      expect(personNameKey('SAM')).toBe('sam');
    });
  });
});
