# F0 — Practice

_Status: Approved · Spec: [F0-practice.md](../specs/features/F0-practice.md)_

## Tasks

### F0.T1 Greeting function
- **Files:** `app/api/src/domain/practice-greet.ts` (new), `app/api/src/domain/practice-greet.spec.ts` (new)
- **Does:** `greet(name)` returns "Hello, {name}!".
- **Covers:** F0.R1, F0.AC1
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC1\b"` passes.

### F0.T2 Add function
- **Files:** `app/api/src/domain/practice-add.ts` (new), `app/api/src/domain/practice-add.spec.ts` (new)
- **Does:** `add(a, b)` returns a + b.
- **Covers:** F0.R2, F0.AC2
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC2\b"` passes.

### F0.T3 Subtract function
- **Files:** `app/api/src/domain/practice-subtract.ts` (new), `app/api/src/domain/practice-subtract.spec.ts` (new)
- **Does:** `subtract(a, b)` returns a - b.
- **Covers:** F0.R3, F0.AC3
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC3\b"` passes.

### F0.T4 Multiply function
- **Files:** `app/api/src/domain/practice-multiply.ts` (new), `app/api/src/domain/practice-multiply.spec.ts` (new)
- **Does:** `multiply(a, b)` returns a * b.
- **Covers:** F0.R4, F0.AC4
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC4\b"` passes.

### F0.T5 isEven function
- **Files:** `app/api/src/domain/practice-is-even.ts` (new), `app/api/src/domain/practice-is-even.spec.ts` (new)
- **Does:** `isEven(n)` returns true when n is even, otherwise false.
- **Covers:** F0.R5, F0.AC5
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC5\b"` passes.

### F0.T6 Double function
- **Files:** `app/api/src/domain/practice-double.ts` (new), `app/api/src/domain/practice-double.spec.ts` (new)
- **Does:** `double(n)` returns n * 2.
- **Covers:** F0.R6, F0.AC6
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC6\b"` passes.

### F0.T7 Square function
- **Files:** `app/api/src/domain/practice-square.ts` (new), `app/api/src/domain/practice-square.spec.ts` (new)
- **Does:** `square(n)` returns n * n.
- **Covers:** F0.R7, F0.AC7
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC7\b"` passes.

### F0.T8 Negate function
- **Files:** `app/api/src/domain/practice-negate.ts` (new), `app/api/src/domain/practice-negate.spec.ts` (new)
- **Does:** `negate(n)` returns -n.
- **Covers:** F0.R8, F0.AC8
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC8\b"` passes.

### F0.T9 Triple function
- **Files:** `app/api/src/domain/practice-triple.ts` (new), `app/api/src/domain/practice-triple.spec.ts` (new)
- **Does:** `triple(n)` returns n * 3.
- **Covers:** F0.R9, F0.AC9
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC9\b"` passes.

### F0.T10 Half function
- **Files:** `app/api/src/domain/practice-half.ts` (new), `app/api/src/domain/practice-half.spec.ts` (new)
- **Does:** `half(n)` returns n / 2.
- **Covers:** F0.R10, F0.AC10
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC10\b"` passes.

### F0.T11 isOdd function
- **Files:** `app/api/src/domain/practice-is-odd.ts` (new), `app/api/src/domain/practice-is-odd.spec.ts` (new)
- **Does:** `isOdd(n)` returns true when n is odd, otherwise false.
- **Covers:** F0.R11, F0.AC11
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC11\b"` passes.

### F0.T12 Increment function
- **Files:** `app/api/src/domain/practice-increment.ts` (new), `app/api/src/domain/practice-increment.spec.ts` (new)
- **Does:** `increment(n)` returns n + 1.
- **Covers:** F0.R12, F0.AC12
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC12\b"` passes.

### F0.T13 Decrement function
- **Files:** `app/api/src/domain/practice-decrement.ts` (new), `app/api/src/domain/practice-decrement.spec.ts` (new)
- **Does:** `decrement(n)` returns n - 1.
- **Covers:** F0.R13, F0.AC13
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC13\b"` passes.

### F0.T14 Quadruple function
- **Files:** `app/api/src/domain/practice-quadruple.ts` (new), `app/api/src/domain/practice-quadruple.spec.ts` (new)
- **Does:** `quadruple(n)` returns n * 4.
- **Covers:** F0.R14, F0.AC14
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC14\b"` passes.

### F0.T15 Cube function
- **Files:** `app/api/src/domain/practice-cube.ts` (new), `app/api/src/domain/practice-cube.spec.ts` (new)
- **Does:** `cube(n)` returns n * n * n.
- **Covers:** F0.R15, F0.AC15
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC15\b"` passes.

### F0.T16 isPositive function
- **Files:** `app/api/src/domain/practice-is-positive.ts` (new), `app/api/src/domain/practice-is-positive.spec.ts` (new)
- **Does:** `isPositive(n)` returns true when n is greater than 0, otherwise false.
- **Covers:** F0.R16, F0.AC16
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC16\b"` passes.

### F0.T17 isNegative function
- **Files:** `app/api/src/domain/practice-is-negative.ts` (new), `app/api/src/domain/practice-is-negative.spec.ts` (new)
- **Does:** `isNegative(n)` returns true when n is less than 0, otherwise false.
- **Covers:** F0.R17, F0.AC17
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC17\b"` passes.

### F0.T18 isZero function
- **Files:** `app/api/src/domain/practice-is-zero.ts` (new), `app/api/src/domain/practice-is-zero.spec.ts` (new)
- **Does:** `isZero(n)` returns true when n is 0, otherwise false.
- **Covers:** F0.R18, F0.AC18
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC18\b"` passes.

### F0.T19 Sum list function
- **Files:** `app/api/src/domain/practice-sum-list.ts` (new), `app/api/src/domain/practice-sum-list.spec.ts` (new)
- **Does:** `sumList(numbers)` returns their sum. The test in practice-broken.spec.ts fails on purpose. Never change it. Report Done once sumList and its own test are written.
- **Covers:** F0.R19, F0.AC19
- **Done when:** `npm test -w app/api -- -t "\bF0\.AC19\b"` passes.
