# WegMusiqa contributor instructions

## Git workflow

- Work on main unless the user requests a different branch.
- Use the repository-local Git name brook-hub7777 and preserve the configured GitHub email. Verify the effective author with `git var GIT_AUTHOR_IDENT`.
- After creating or completing a meaningful edit to a file, stage that file alone with `git add -- <path>` and commit immediately. Keep unrelated changes out of the index.
- Use a concise Conventional Commit message starting with feat, fix, style, refactor, or chore.
- Do not pass --author or add co-author or AI attribution trailers.
- The initial setup push is the only automatic push. Push later commits only when the user explicitly requests it.

## Application checks

- Use React, TypeScript, Tailwind CSS, and Vite. Keep media playback mounted when changing player views.
- Preserve touch controls, keyboard navigation, focus restoration, and reduced motion.
- Run `npm run build` after code changes. Run `npm test` for player and navigation changes with Chrome installed.
- Keep dependencies, build output, local scratch files, and secrets out of version control.
