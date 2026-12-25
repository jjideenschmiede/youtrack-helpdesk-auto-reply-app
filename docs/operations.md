# Operations

## Where changes go

The app is developed in our GitLab. The GitHub repository is a read-only mirror that receives every change automatically, so everything in this repository is public.

## Pipeline

| Trigger | Job | What it does |
| --- | --- | --- |
| Merge request, `main` | `npm-validate` | `npm run lint`, `npm test`, `npm run build` |
| Merge request, `main` | `qodana-code-quality` | Qodana with the recommended profile and the license check. May fail without stopping the pipeline. |
| `main` | `youtrack-deploy` | Uploads the app to the YouTrack instance of the environment `production`. |
| Tag `vX.Y.Z` | `release` | Tests, builds, writes the release notes, packs the zip and creates the release. |
| Tag `vX.Y.Z` | `marketplace-publish` | Uploads the zip to the JetBrains Marketplace. |

Every push to `main` is uploaded to the YouTrack instance in the CI/CD variables right after the checks. Customers get a change only with a release.

CI/CD variables:

| Variable | Used by |
| --- | --- |
| `YOUTRACK_HOST`, `YOUTRACK_API_TOKEN` | `youtrack-deploy`. `YOUTRACK_API_TOKEN` is the legacy name that the upload tool still reads. Locally the README uses `YOUTRACK_TOKEN`. |
| `JETBRAINS_MARKETPLACE_PLUGIN_ID` | `marketplace-publish`. Without it the job does not run. |
| `JETBRAINS_MARKETPLACE_TOKEN` | `marketplace-publish`. Without it the job fails. |

## Release

1. Set the new version in `manifest.json` and `package.json` (and `package-lock.json` through `npm install`).
2. Merge to `main`.
3. Tag the commit with `v` plus the version, for example `v0.2.0`.

The `release` job fails when the tag and the version in `manifest.json` differ. A tag with a suffix such as `v0.3.0-beta.1` is published to the Marketplace channel `eap`, a plain version to the default channel.

On GitHub the mirrored tag starts the workflow `release.yml`, which builds the same zip and creates the GitHub release. It only reacts to plain versions without a suffix.

### Change notes

The release notes are generated from the subjects of the commits since the previous tag: `feat` becomes "Features", `fix` becomes "Fixes", `perf` becomes "Performance", and a `!` after the type becomes "Breaking Changes". Other types are left out. The same text is written as `changeNotes` into the manifest of the package and shown in YouTrack and in the Marketplace.

The subject of a `feat` or `fix` commit is therefore read by customers. Write it as a sentence about what changes for the user.

## A reply was not sent

1. Open the "Auto Reply" tab of the project. It shows the last error with its time and ticket. The same message is in the log of the app, with the prefix `helpdesk-auto-reply: `.
2. "Unexpected error" means an exception that the app does not know. Its message and stack are only in the log.
3. A failed reply is not repeated. After the cause is fixed, only new tickets and comments get a reply.

When nothing was sent and no error is shown, the reply was never queued. Check in this order: the message came from a customer and not from an agent, the automatic replies and the rule are switched on, the rule fits the event and the time in the time zone of the project, the ticket is still within the cooldown, and the customer reached the limit of 5 replies per hour. Only the last case writes a line to the log.

## An assistant does not see the tools

The URL of the MCP server needs `customToolPackages=helpdesk-auto-reply`, and the client has to reconnect after every update of the app. See `docs/integrations/youtrack.md`.
