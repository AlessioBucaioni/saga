# Self-Healing Plugin — Internal Best Practices

This document collects the coding practices we expect across the codebase.  
The goal is simple: keep the project predictable, easy to debug, and friendly for anyone who joins later.

---

## 1. Why This Exists

A consistent code style saves time. It reduces “what does this do?”, cuts down the noise in pull requests, and prevents the same mistakes from creeping back into the code. The rules below are enforced by ESLint and Prettier, and the rest are conventions we follow as a team.

---

## 2. Project-wide Principles

### Keep things readable

Short functions, clear naming, and predictable control flow go a long way. If you need a comment to explain what a line does, it may be too clever.

### Prefer explicitness

TypeScript works best when types are obvious and not left to guesswork. Avoid shortcuts that hide what’s actually happening.

### Keep layers separate

Follow the folder structure strictly:

- AdapterLayer
- BusinessLogicLayer
- CoreOrchestrationLayer
- PresentationLayer
- types

Cross-layer imports should always make sense. Avoid “spaghetti imports”.

### Don’t let errors slip silently

Anything async should be awaited or explicitly ignored using `void`. Unhandled async work is a huge source of hidden bugs in VS Code extensions.

---

## 3. TypeScript Best Practices

These match TypeScript community norms and the rules we’ve enabled:

### No `any`

`any` silently breaks type safety. If a type isn’t obvious, create a small interface or type alias. When dealing with unknown external objects, use `unknown` and narrow it safely.

### Explicit return types

All functions should explicitly declare a return type. This avoids inferred return types becoming unstable over time.

### Avoid non-null assertions (`!`)

If something can be null or undefined, check it. Assertions hide genuine bugs.

### Narrow types early

Use guards (`if (!value) return`) instead of writing code that assumes everything is valid.

### Prefer interfaces for reusable shapes

Interfaces extend cleanly and make code more descriptive.

### Keep imports clean

Our ESLint rules enforce:

- import groups separated by blank lines
- alphabetical ordering
- unused imports removed automatically

Let the linter do its job. Don’t fight it.

---

## 4. Our ESLint Rules (What’s Actually Enforced)

A quick summary of the important rules:

### Type Safety

- `@typescript-eslint/no-explicit-any` — prevents `any`
- `@typescript-eslint/explicit-function-return-type` — enforces explicit returns
- `@typescript-eslint/no-non-null-assertion` — avoids unsafe `!`
- `@typescript-eslint/no-shadow` — no variable shadowing

### Async & Promises

- `@typescript-eslint/no-floating-promises` — all promises must be awaited
- `@typescript-eslint/no-misused-promises` — prevents unsafe async patterns

### Imports

- `import/order` — structured import groups with blank lines
- `unused-imports/no-unused-imports` — unused imports auto-removed
- `import/no-cycle` — warns when files depend on each other cyclically

### General JavaScript Hygiene

- `eqeqeq` — always strict equality (`===`)
- `no-console` — only allow `console.warn` / `console.error`
- no unused variables (underscore allowed for intentional ignores)

---

## 5. Prettier Rules (Formatting)

Formatting is handled entirely by Prettier.  
No one should manually tweak spacing or argue about stylistic choices.

Key rules:

- 2-space indentation
- Single quotes
- Semicolons
- Automatic line wrapping
- Consistent object/array formatting
- Consistent trailing commas

If the editor is configured correctly, formatting happens on save.

---

## 6. Git Workflow Guidelines

These habits avoid headaches later.

### Never push directly to `main`

Even one-line changes should go into a branch.  
It keeps history clean and PR reviews simple.

### Branch naming

Use descriptive names:

```
feature/llm-validation
fix/config-save-error
refactor/python-runner
```

### Always pull latest `main` before creating a branch

Avoid branching from stale code.

### Before opening a Pull Request

Merge `main` into your branch (not the other way around) to resolve conflicts early.

### Keep PRs small

A PR that takes 30 minutes to read is too large. Small, focused PRs move faster and break less.

### Write meaningful commit messages

“Fix” or “update” doesn’t help anyone.  
A good commit message explains _why_ the change exists.

---

## 7. Folder & Module Structure

### One responsibility per file

Files should be small and focused:

- one class
- one main function
- or one group of related helpers

### No “God modules”

Avoid files that know too much about other layers.

### Types live under `types/`

Shared types should not be duplicated across layers.

---

## 8. Testing & Debugging Habits

Not enforced yet, but encouraged:

- Test isolated units instead of full workflows
- Log to the output channel, not `console.log`
- Use early returns to simplify nested logic

---

## 9. When in Doubt

If you’re unsure about a rule:

1. Check ESLint warnings
2. Check how similar files handle it
3. Ask for a lightweight review

Consistency matters more than personal preference.

---
