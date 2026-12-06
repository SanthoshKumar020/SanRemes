# Deploy chain

- Run `npm run build` alone and check its exit code before `git push`.
  Piping build output through `grep | head` masks failures — the
  pipeline's exit code is `head`'s. That once pushed a
  CSS-Modules-broken commit (pure-selector error on `:global(body)`).
- Same trap with CI watches: `gh run watch | tail` masks a failed run
  (exit code is `tail`'s). Always check the unpiped `gh run watch`
  exit code.
- Vercel keeps the previous good deploy on a failed build, but the fix
  still costs a round trip.
- After a VM restart, `git push` may fail with "could not read
  Username": the `hatch-git` wrapper reads global git config from
  `/var/lib/hatch/git/config`, which a restart wipes. Fix:
  `GIT_CONFIG_GLOBAL=/home/hatch/.gitconfig git push`. Re-verify with
  `git ls-remote origin master`.
- Never use `git stash` across worktrees: it is repo-global, not
  per-worktree, and cross-contaminates. Use temp commits instead.
