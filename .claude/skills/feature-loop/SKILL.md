---
name: feature-loop
description: Run the approved plan for one feature (F<N>) task by task through the developer agent, rerunning each task's tests and committing each task that passes, at most five tasks per run. Opens the PR through open-pr once every task is committed. Use when the user runs /feature-loop F<N> <target-branch>.
argument-hint: "F<N> [target-branch]"
disable-model-invocation: true
model: haiku
---

# Run a feature plan, task by task

Work through one approved plan with the `developer` agent, one task at a time. This skill runs in the main conversation. It writes no code, never edits a plan or a spec, never pushes and never merges. It reads files, runs git and test commands, calls the agent, and hands the finished branch to open-pr.

Target feature and branch: **$ARGUMENTS**

## 1. Arguments

- The first word is the feature. Accept `F5`, `f5` or `5`, and normalize it to `F<N>`.
- The second word is the target branch for the PR.
- If either is missing, ask for it and do nothing else until it is answered.

## 2. Pre-flight guards

Stop, say why, and change nothing if any of these fail:

- `docs/plans/F<N>-*.md` is missing, or the spec with the same file name in `docs/specs/features/` is missing.
- The plan's `_Status:` line does not say `Approved`.
- `git branch --show-current` returns `main` or the target branch.
- `git status --porcelain -uall` lists a path outside `docs/activities-outputs/`. List those paths. Ignore that folder: hooks rewrite the session logs and `usage.md` on their own.

## 3. Resume from git

- Read every `### F<N>.T<k>` heading in the plan, in plan order. Keep each ID and its title.
- Run `git log --format=%s`. A task is done if a subject starts with `F<N>.T<k>:`. Keep the colon, so T1 does not match T10.
- Show the done tasks and the remaining tasks.
- If no tasks remain, go to section 7.
- This run's batch is the first 5 remaining tasks. List them numbered 1 to 5. Never hand off a task outside the batch.

## 4. Per-task cycle

Run this for each task in this run's batch, in plan order. One task at a time. Never run the developer agent in parallel.

a. **Hand off.** Call the `developer` agent (Agent tool, `subagent_type: developer`). Send only:
- the task ID and title, and its Files, Does, Covers and Done when lines, copied exactly from the plan;
- the text of each AC and rule the task covers, copied from the spec;
- the rows of the spec's API table for every endpoint the task builds or calls, copied exactly;
- the spec path and the plan path.

Never send the whole plan.

b. **Read the report.** If it says Blocked or Partial, go to section 5. Keep the "Needs human review" line for the final report.

c. **Check.** If it says Done, rerun each command in the task's "Done when" line yourself. Skip long-running servers such as `npm run dev`, and list them for the user as manual checks. "No tests found" or 0 tests passed is a failure, unless the task's Covers line says it has no ACs.

d. **Retry.** If a check fails, you must call the developer agent again with the same task, plus the failing output. Do this even if you think a retry cannot fix it. Do not stop or ask the user about a failing check until all 3 retries have run. Retry at most 3 times, so at most 4 agent runs per task. After each run, repeat step c. If it still fails, go to section 5. A Blocked or Partial report on any retry still stops the loop at once, even if the check passes: go to section 5 and commit nothing.

e. **Scope.** Run `git status --porcelain -uall`, ignoring `docs/activities-outputs/`. Every other changed path must be in the task's Files list. The exception is `package.json` and `package-lock.json` for dependency changes, which are allowed. Anything else needs a person: go to section 5.

f. **Commit.** Stage the task's changed paths by name with `git add <paths>`. Never use `git add -A`, and never stage anything under `docs/activities-outputs/`. Run `git commit -m "F<N>.T<k>: <title>"`. Do not ask first.

g. **Next.** Write `Committed <n> of <total> in this batch`. If <n> equals <total>, the batch is over: do not call the developer agent again, even if the plan has more tasks. Go to section 7 if every task in the plan has a commit, otherwise go to section 6. Only if <n> is less than <total>, go to step a for the next task.

## 5. Stop rule

Stop the loop when:
- the agent reports Blocked or Partial;
- the checks still fail after 3 retries;
- a decision needs a person: a changed file outside the task's Files list, or a task that contradicts the spec, the rules or the code.

Never ask "continue?" between tasks. When stopping:
- Leave the changes uncommitted. Do not commit or revert them.
- Report the task ID and title, the cause, the agent's Blocked or Partial text or the decision needed, the failing output in full, and what the user should do next.
- Say that the next run will refuse to start while changes sit outside `docs/activities-outputs/`. The user must commit, discard or fix them first.

## 6. Batch limit

Commit at most 5 tasks per run. When the batch is finished and tasks remain, stop. Say how many tasks are left, and list their IDs. Ask the user to run `/feature-loop F<N> <target-branch>` again for the next batch. Do not open a PR.

## 7. Finish

Run this only when every task in the plan has a commit.

- If `docs/activities-outputs/session-logs` or `docs/activities-outputs/usage.md` has changes, stage those two paths and commit them as `chore: add F<N> session logs and usage`. Skip this if nothing changed.
- Run `git status --porcelain -uall`. If any path outside `docs/activities-outputs/` is listed, stop and list the files.
- Run the open-pr skill with the arguments `<target-branch> auto`.
- Report the PR URL, the tasks committed in this run, and every "Needs human review" item from this run's agent reports.
