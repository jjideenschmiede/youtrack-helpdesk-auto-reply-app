# Architecture

The app has no server of its own. Everything runs inside YouTrack: two workflow rules, one HTTP handler and three MCP tools as backend scripts, and one React widget in the project settings. All state is kept in extension properties.

## Parts

| Part | Source | Role |
| --- | --- | --- |
| Queue rule | `src/backend/enqueue.ts` | On-change rule. Decides whether a ticket gets a reply and whether it starts or stops waiting for an agent. Sends nothing. |
| Send rule | `src/backend/dispatch.ts` | Scheduled rule, every minute. Posts the queued replies and the follow-ups that are due. |
| HTTP handler | `src/backend/admin.ts` | `admin/load` and `admin/save` for the widget, scoped to the project. |
| MCP tools | `src/backend/tool-*.ts`, `assistant.ts` | `get`, `save_rule`, `set_enabled`. `assistant.ts` holds what the tools share: project lookup, permission check, the description of the settings. |
| Widget | `src/widgets/auto-reply` | Settings tab at the extension point `PROJECT_SETTINGS`, React 19 with Ring UI. |
| Shared types | `src/shared/types.ts` | The settings and the view that backend and widget exchange. |

The modules without a YouTrack export are pure logic and are the ones the unit tests cover directly:

- `config.ts`: validation of the settings, rule matching, the limits of the settings
- `schedule.ts`: local times, periods, business hours
- `queue.ts`: the state of one ticket and the limits per ticket and per customer
- `template.ts`: placeholders and escaping of customer values
- `common.ts`: everything that touches YouTrack entities, and the names of the extension properties
- `errors.ts`, `i18n.ts`: error codes and their messages in English and German

## Stored data

Declared in `entity-extensions.json`. All values except the two flags are JSON strings.

| Entity | Property | Content |
| --- | --- | --- |
| Project | `autoReplyConfig` | The settings (`Config`) plus `updatedBy`, `updatedAt` and `updatedAssisted` for "Last changed by". |
| Project | `autoReplyStatus` | Counter of sent replies, the last sent reply and the last error (`Status`). |
| Issue | `autoReplyState` | `pending` (a reply is queued, with the ID of its rule), `waiting` (since when the customer waits), `lastSentAt`, `sent`, `followUps`. Empty when nothing ever happened in the ticket. |
| Issue | `autoReplyPending` | `true` while `pending` is set. |
| Issue | `autoReplyWaiting` | `true` while `waiting` is set. |
| User | `autoReplyRecent` | Times of the automatic replies queued for this customer within the last hour, for the limit of 5 per hour across all tickets and projects. |

The two flags only mirror the state. They exist so that the send rule can find its tickets with `Issue.findByExtensionProperties`. Always write the state with `common.writeState`, which keeps the flags in step.

Stored values are read defensively: `config.parse` and `queue.parse` never throw, drop what is invalid and fill in defaults. A new field therefore needs a default there, because installed instances keep the values that older versions wrote.

## Flow of a reply

1. A customer creates a ticket or comments. The queue rule runs for reported issues of helpdesk projects when the issue becomes reported, becomes resolved or gets comments.
2. The rule checks, in this order: no reply is queued already, the ticket was not answered for its creation before or the cooldown is over, a rule fits the event and the local time, and the customer is below the hourly limit. Then it stores `pending` with the ID of the rule. The rule is chosen here, with the time of arrival.
3. Within a minute the send rule picks the ticket up, looks the rule up by its ID and posts the comment in the name of the account that replies. The comment is created first and made public afterwards. If it cannot be made public, it is deleted.
4. The result goes to the state of the ticket and to the status of the project. A reply that fails is dropped and not sent later.

## Flow of a follow-up

1. When a customer writes and the project has an enabled rule for unanswered tickets, the queue rule sets `waiting` with the current time, unless the ticket already waits or has had 5 follow-ups.
2. A public comment of an agent or resolving the ticket clears `waiting`. The app tells its own reply from a manual one by time: a comment of the account that replies counts as automatic when it was created within 60 seconds of `lastSentAt`. A manual comment of the same account therefore ends the waiting.
3. Every minute the send rule reads the waiting tickets and keeps those in which a follow-up is due or the waiting has to end (project switched off, ticket resolved, 5 follow-ups reached, waiting for more than 31 days). The rule is chosen at that moment, not when the waiting started.
4. A sent follow-up clears `waiting`. The next message of the customer starts a new waiting period.

## Limits of one run

The search of the send rule is a function that returns a query with the IDs of the tickets to handle. Per run it takes at most 50 tickets, queued replies first, and reads at most 500 waiting tickets to find the ones that are due. With nothing to do it returns `created: 1970-01-01`, a query that matches no issue.

The search runs every minute over all projects of the instance, so its cost per waiting ticket matters. It reads and parses the settings once per project and run, and works out once per project which follow-up rules are active at the local time. Per ticket it only parses the state of the ticket and compares times.

`common.readConfig` keeps the parsed settings of up to 20 projects by their stored text and returns the same frozen object to every caller. Build a new object to change settings, as `config.normalize` and `config.saveRule` do. Not verified: whether YouTrack keeps the state of a script module between two runs. The app does not rely on it.

## Time

Schedules are compared as local time strings in the form `yyyy-MM-ddTHH:mm` in the time zone of the project. The backend gets them from the `format` function of the YouTrack scripting API. Periods are compared as strings, business hours as minutes of the day.

The widget shows which rules are active right now and calculates this itself, with `isActive` and `localNow` in `src/widgets/common/format.ts`. This is a second implementation of `src/backend/schedule.ts`. Change both together.

## Validation and errors

`config.normalize` is the only strict validation. The widget and the MCP tools both save through it, so they accept the same values.

Errors that the user should read are raised with `failure(code, params)`. The code needs a message in both languages in `src/backend/i18n.ts`. Every other exception is shown as a generic message, and its text and stack go to the log of the app only, with the prefix `helpdesk-auto-reply: `. The widget passes the language as the query parameter `lang`, the tools use the language of the connected user, and the error stored in the status of the project is always English.

## Build

`vite.config.backend.ts` compiles every `.ts` file in `src/backend` to a CommonJS file of the same name in the root of `dist`. A new file there is picked up without further configuration. YouTrack recognises the scripts by their export: `rule`, `httpHandler` or `aiTool`. `vite.config.ts` then bundles the widget into `dist/widgets` and copies `manifest.json`, `entity-extensions.json` and `public/` next to the scripts. The backend build empties `dist`, so it has to run first, as `npm run build` does.

`test/workflows.test.ts` runs the two rules against a mocked scripting API. The other tests call the pure modules directly.
