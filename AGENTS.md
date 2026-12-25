# YouTrack Helpdesk Auto Reply App

A YouTrack app that answers tickets in helpdesk projects automatically and follows up on tickets that no agent answered in time. It is published in the JetBrains Marketplace, and this repository is mirrored to GitHub.

## Commands

- `npm run build`: type-check, compile the backend, bundle the widget into `dist` and validate the app
- `npm test`: unit tests with Vitest
- `npm run lint`: ESLint, no warnings allowed
- `npm run typecheck`: the three TypeScript projects (backend, widget, tooling)
- `npm run preview`: the widget with mocked data at `http://localhost:5198/preview/index.html`
- `npm run pack`: zip `dist` for distribution
- `npm run upload`: upload `dist` to the YouTrack in `YOUTRACK_HOST` with `YOUTRACK_TOKEN`

## Rules

- The repository is public. No customer names, internal hostnames or details of our infrastructure in code, docs or commits.
- All code is TypeScript, including tests, build configuration and CI scripts. Do not add JavaScript files.
- Check the project type and the permission on the server in every entry point: rules, HTTP endpoints and MCP tools. YouTrack does not limit the app to helpdesk projects.
- Save settings only through `config.normalize`, so the widget and the MCP tools accept the same values.
- Write the state of a ticket only with `common.writeState`. It keeps the flags in step that the send rule searches for.
- Stored values from older versions stay in installed instances. A new field needs a default in `config.parse` or `queue.parse`.
- Raise errors for the user with `failure(code)` and add the message in English and German to `src/backend/i18n.ts`. Texts of the widget go into both languages in `src/widgets/common/i18n.ts`.
- Values that a customer controls (summary, name) reach the reply only through `template.plain`.
- The schedule logic exists twice, in `src/backend/schedule.ts` and in `src/widgets/common/format.ts`. Change both together.
- The limits are repeated in `README.md` and in the mocked data of `preview/main.ts`. Update them when a limit changes.
- The widget should look like a part of YouTrack. See the section "Widget" in `docs/integrations/youtrack.md` before changing the layout.
- The subjects of `feat` and `fix` commits become the public change notes of a release.
- `README.md` is the documentation for users. Update it when behaviour, a setting or an MCP tool changes.

## Documentation

- `docs/architecture.md`: read before changing the rules, the stored data or the build
- `docs/integrations/youtrack.md`: read before working with the scripting API, the SLA, MCP tools or the widget
- `docs/operations.md`: read before a release, a change to the pipeline or when a reply was not sent
