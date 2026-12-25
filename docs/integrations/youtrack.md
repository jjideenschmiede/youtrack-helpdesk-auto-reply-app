# YouTrack

Behaviour of YouTrack that shaped the app and that the code does not explain. The app targets YouTrack 2026.2, see `minYouTrackVersion` in `manifest.json`. Statements marked "Not verified" describe what the code does without a confirmed reason.

## Project types

An app cannot be limited to one type of project, so it can be attached to every project. The app checks on the server whether the project is a helpdesk project, in the rules, in both HTTP endpoints and in the MCP tools (`common.isHelpdesk`). The widget only shows a note in other projects.

## Permissions

- The widget and the HTTP endpoints declare `UPDATE_PROJECT` in the manifest and in `admin.ts`. Not verified: whether YouTrack enforces the `permissions` of an endpoint, which the type definitions of the scripting API do not list.
- MCP tools run as the connected user and have no declared permission. Each tool checks `UPDATE_PROJECT` itself through `assistant.requireProject`. A user who cannot even read the issues of a project gets "project not found", so the tools do not reveal which projects exist.

## Comments and the SLA

- YouTrack measures the reply goals of an SLA policy until the first public comment of an agent. The automatic reply is such a comment and stops the `First Reply` timer. A follow-up rule that waits for the `First Reply` deadline never fires in a ticket that already got an automatic reply.
- The account that replies must be an agent of the project, must not be banned, must not be a reporter and needs `CREATE_COMMENT` (`common.resolveAuthor`). This is checked when the settings are saved and again before every reply.
- The SLA deadline is read from the issue field with the name stored in the rule and is used only when the value is a number (a timestamp). The settings offer all project fields of the type `date and time`.
- A reply is created with `issue.addComment(text, author)`, and its visibility is cleared afterwards. Not verified: with which visibility YouTrack creates the comment when the restriction is not cleared.

## Time zones

The list of time zones in the settings comes from the browser (`Intl.supportedValuesOf`), the schedules are evaluated by YouTrack. On save the widget sends the current local time in the selected zone, and the backend formats the current time in the same zone with the scripting API. When the two differ by more than 7 minutes, or YouTrack cannot format the zone, the save is rejected with "time zone is not known to YouTrack" (`common.checkTimeZone`).

## Backend scripts

- YouTrack runs CommonJS. The scripting API (`@jetbrains/youtrack-scripting-api/*`) exists only at run time and stays external in the build.
- The build rewrites `require('./name.js')` to `require('./name')`. Not verified: whether YouTrack would also resolve the path with the extension.
- `console` is the only global the backend uses. Its output is the log of the app.

## MCP tools

- The name of a tool is `aiToolPrefix` from the manifest plus the name in the script, for example `helpdesk_auto_reply_get`.
- YouTrack offers the tools of an app only when the URL of the MCP server lists the app: `customToolPackages=helpdesk-auto-reply`.
- After the app is installed or updated, a client has to disconnect and reconnect to see new or changed tools.

## Updates and removal

Deleting the app deletes its extension properties and with them the settings and the rules of all projects. Updates are installed over the existing app.

## Widget

- The widget runs in a frame that YouTrack provides. `YTApp.register()` returns the host, `YTApp.locale` the language of the user. `host.fetchApp` with `scope: true` calls the endpoints of the app for the current project, `host.fetchYouTrack` the REST API of YouTrack.
- The local preview (`npm run preview`) replaces the host with mocked data and does not show the frame. Missing page padding is invisible there. Check layout changes in a real YouTrack as well.
- The widget should look like a part of YouTrack and like our other YouTrack apps: Ring UI components, page padding, no page title of its own, a muted intro, a grid with the labels in a column on the left, help texts below the control and sections divided by a line. `youtrack-external-time-tracking-app` is the reference for settings tabs, `youtrack-issue-template-app` for the style of the app icon.
