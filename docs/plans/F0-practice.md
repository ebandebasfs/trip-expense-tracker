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
