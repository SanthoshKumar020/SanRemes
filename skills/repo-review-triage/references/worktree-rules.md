# Worktree rules

- One worktree per coordinator. Multiple coordinators sharing one repo
  checkout race on branch switches and commits — two worker commits
  once landed on sibling branches, and a commit briefly landed on the
  wrong branch.
- The main checkout stays the merge point. Merges happen in a separate
  merge checkout, never in a builder's worktree.
- Never use `git stash` across worktrees: it is repo-global, not
  per-worktree, and cross-contaminates. Use temp commits instead.
- One edit per file per message. Two batched edits to the same file
  once truncated a file from 14,888 lines to 5,141.
- A worktree is verified clean (`git status --short` empty) before
  work starts; no code is written in a dirty tree.
