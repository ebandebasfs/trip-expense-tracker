---
name: open-pr
description: Push the current branch and open or update a PR into a target branch, with a drafted title and summary. Asks before pushing unless given auto. Use when the user runs /open-pr <base-branch> or asks to open a PR for the current branch.
argument-hint: "<base-branch> [auto]"
model: haiku
---

# Open or update a pull request

Push the current branch and open a PR into the base branch, or update the PR that already exists. This skill writes no code and changes no commits. It never force-pushes, never pushes to the base branch or `main`, and never merges.

Arguments: **$ARGUMENTS**

## 1. Read the arguments

- The first word that is not `auto` is the base branch, for example `/open-pr week-3`.
- `auto` anywhere in the arguments turns on auto mode.
- No base branch → ask for it. In auto mode, stop and say a base branch is required.

## 2. Guards

Get the current branch with `git branch --show-current`.

Stop with a clear message, and change nothing, if any of these fail:

- `gh auth status` fails. Say gh is not logged in.
- `git status --porcelain` shows changes outside `docs/activities-outputs/`. Ignore that folder: the session-log hook rewrites the current session's log after every turn. List the other files.
- The current branch is the base branch or `main`.
- After `git fetch origin <base>`, `git log origin/<base>..HEAD` is empty. Say there are no new commits.

## 3. Title

- Collect the commit subjects in `origin/<base>..HEAD` that start with `F<N>.T<k>:`, and collect their feature IDs (`F<N>`).
- If there is exactly one feature ID, read the H1 of `docs/plans/F<N>-*.md` (for example `# F3 — People`) and use `F3: People` as the title.
- Otherwise, ask for a title. In auto mode, stop and say why: the branch has no single feature ID.

## 4. Body

Write the body to `.git/open-pr-body.md` with the Write tool. It sits inside `.git`, so it is never committed.

- A 2–3 sentence summary of what the branch does, from the commit subjects and `git diff --stat origin/<base>...HEAD`. Plain facts, no praise.
- `## Commits`: one bullet per commit, `<short sha> <subject>`, oldest first.
- `## Files changed`: the `git diff --stat origin/<base>...HEAD` output in a code block.

## 5. Preview

- Run `gh pr list --head <branch> --base <base> --state open --json number,url` to see whether a PR exists.
- Show the base branch, the head branch, the title, the body, and whether this will create a new PR or update PR #<number>.
- Ask:

> Push and open the PR? (yes/no)

- Anything but yes → stop.
- In auto mode, skip the question but still show the preview.

## 6. Act

- Run `git push -u origin HEAD`.
- If no open PR exists, run `gh pr create --base <base> --head <branch> --title "<title>" --body-file .git/open-pr-body.md`.
- If one exists, run `gh pr edit <number> --title "<title>" --body-file .git/open-pr-body.md`.
- Never force-push. Never push to the base branch or `main`. Never merge.

## 7. Report

- Give the PR URL.
- Say whether the PR was created or updated.
- Remind the user: the tests run on every push, but the AI review only runs when the PR is opened or reopened.
