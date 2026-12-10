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
