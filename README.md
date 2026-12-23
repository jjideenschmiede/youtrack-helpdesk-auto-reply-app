# YouTrack Helpdesk Auto Reply App

A YouTrack app for helpdesk projects: answer new tickets and customer replies automatically, always, during a period such as company holidays or outside your business hours, and follow up on tickets that nobody answered in time. The reply is posted as a public comment in the name of a service account or an agent.

---

<div>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/youtrack-certified-partner-white.svg">
    <img src="docs/images/youtrack-certified-partner-black.svg" alt="YouTrack Certified Partner" align="middle">
  </picture>
  <img src="docs/images/spacer.png" width="40" height="1" alt="" align="middle">
  <img src="docs/images/youtrack-honored-app-creator.png" alt="Honored YouTrack App Creator" height="120" align="middle">
</div>

## YouTrack Apps, TeamCity Plugins & more

### J&J Ideenschmiede GmbH - Your Partner for JetBrains Solutions

We are **YouTrack Certified** and **TeamCity Certified** developers, specializing in custom solutions for JetBrains products.

👉🏼 Visit our [website](https://www.jj-ideenschmiede.de) to learn more about our services.

---

## Features

The app adds an "Auto Reply" tab to the settings of every project it is attached to. Everything is configured there, per project.

- Choose the account that replies: a dedicated service account or one of the agents of the project
- Create up to 20 rules, each with its own text, and switch every rule on and off
- Reply to new tickets, to customer replies in existing tickets or to both
- Follow up on unanswered tickets: when no agent replied to the customer in time, after a fixed number of hours or before the deadline of the SLA policy of the project
- Three kinds of schedules: always, during a period with a start and an end, for example company holidays, or outside business hours with business days and times
- Periods and business hours are in the time zone of the project that you pick in the settings
- Placeholders for the ticket ID, the summary, the name of the customer and the project name in the text, Markdown is supported
- A cooldown prevents that a customer gets one automatic reply after the other and stops e-mail loops with other auto responders
- The settings show which rules are active right now, how many automatic replies were sent, why the last one failed and who changed the settings last
- MCP tools for AI assistants: read the automatic replies of a project, create or change a rule, for example an absence note for the holidays, and switch the replies or a single rule on and off
- Changes that an AI assistant made are marked as `ai-assisted`
- User interface in English and German, based on the user's YouTrack language, in the light and dark theme of YouTrack

## Requirements

- YouTrack 2026.2 or later
- A helpdesk project

## Installation

1. Download the latest release from the JetBrains Marketplace
2. Go to the YouTrack Administration area
3. Navigate to Apps
4. Click "Upload app zip"
5. Select the downloaded zip file
6. Attach the app to the helpdesk projects that should send automatic replies, in the project settings under "Apps"
7. Open the "Auto Reply" tab in the settings of the project, select the account that replies, add at least one rule and switch the automatic replies on

## Helpdesk projects only

YouTrack has no way to limit an app to one type of project, so the app can be attached to every project. In projects that are not helpdesk projects it does nothing: the settings tab only shows a note, the settings cannot be saved and the rules of the app ignore the issues of the project.

## Configuration

| Setting | Meaning |
| --- | --- |
| Send automatic replies | Switches the automatic replies of the project on and off. The rules are kept. |
| Reply as | The account in whose name the reply is posted. It must be an agent of the project and must not be banned. Add a service account to the agents of the project to use it. |
| Time zone | The time zone for the periods and the business hours of all rules of the project. |
| Cooldown | After an automatic reply, further customer replies in the same ticket are not answered again for this number of hours (1 to 720, default 24). |

Every rule has a name, the event it replies to, a schedule and a text.

| Reply to | The rule answers |
| --- | --- |
| New tickets | a ticket when a customer creates it |
| Customer replies | a comment of the customer in an existing ticket |
| Both | new tickets and customer replies |
| Unanswered tickets | a ticket in which no agent replied to the customer in time, see [Unanswered tickets](#unanswered-tickets) |

| Schedule | The rule answers |
| --- | --- |
| Always | at any time |
| During a period | from the start until right before the end. One of the two can be empty for an open start or an open end. |
| Outside business hours | before the start and from the end of the business hours and on all days that are not business days |

The rules are checked from top to bottom and only the first enabled rule that fits the event and the time answers. Put a rule for company holidays above the rule for business hours, so it wins during the holidays.

The text can contain these placeholders:

| Placeholder | Value |
| --- | --- |
| `{ticketId}` | ID of the ticket, for example `SUP-128` |
| `{summary}` | Summary of the ticket |
| `{reporter}` | Name of the customer who reported the ticket |
| `{project}` | Name of the project |

### Unanswered tickets

A rule for unanswered tickets sends a follow-up, for example "We are on it, please call us if it is urgent", when a customer is still waiting for an agent. A ticket waits from the first message of the customer that no agent answered with a public comment. Private comments and the automatic replies of the app do not count as an answer. The waiting ends when an agent replies in public or the ticket is resolved.

| Send | The rule answers |
| --- | --- |
| After a fixed time | when the customer has been waiting for the number of hours of the rule (1 to 720). These are calendar hours, weekends and nights included. |
| Before the SLA deadline | a number of minutes (0 to 1440) before the deadline in a date and time field of the project, for example `First Reply` or `Next Reply`. The SLA policy of the project keeps the deadline in this field, so its business hours and pauses apply. Without a value in the field, the rule does not answer. |

The schedule of the rule limits when the follow-up is sent: with "Outside business hours" a follow-up that is due during the business hours is sent after their end. Per waiting period one follow-up is sent, by the first enabled rule that is active and due, and a ticket gets at most 5 follow-ups. A ticket that is not answered within 31 days gets no follow-up anymore.

> [!IMPORTANT]
> Every automatic reply is a public comment of an agent, and YouTrack measures the reply goals of an SLA policy until the first public comment of an agent. An automatic reply therefore stops the `First Reply` timer although nobody has answered the customer yet. Keep this in mind when you read the SLA reports.
>
> For the same reason a rule that waits for the `First Reply` deadline never answers a ticket that already got an automatic reply to its creation: the timer is gone. Use "After a fixed time" for the follow-up in projects that confirm every new ticket.

Only users with the permission `Update Project` see the tab and can change the settings. The app checks the project type and the permission on the server for every request.

## MCP Tools

The app provides tools for AI assistants that are connected to YouTrack via the [YouTrack MCP server](https://www.jetbrains.com/help/youtrack/server/model-context-protocol-server.html).

| Tool | Description |
| --- | --- |
| `helpdesk_auto_reply_get` | Returns the settings of a helpdesk project: whether the automatic replies are switched on, the account that replies, the time zone, the cooldown, all rules in their order and the rule that would answer a new ticket or a customer reply right now. |
| `helpdesk_auto_reply_save_rule` | Creates a rule or changes an existing one: name, text, event, waiting time for unanswered tickets, schedule, on or off and its position at the top or the bottom of the list. For example "answer all new tickets in SUP from 24 December to 2 January with this text". |
| `helpdesk_auto_reply_set_enabled` | Switches the automatic replies of a project or a single rule on or off. Rules and texts are kept. |

Every tool runs with the permissions of the connected user, who needs `Update Project` in the helpdesk project, as in the settings. The tools use the same validation as the settings.

The account that replies, the time zone and the cooldown can only be changed in the settings of the project, and rules can only be deleted there. Switching a project on with `helpdesk_auto_reply_set_enabled` requires that the account and the time zone are already set.

When an assistant saved the last change, the settings show `ai-assisted` next to "Last changed by", and `helpdesk_auto_reply_get` returns `aiAssisted`.

### Connecting an AI assistant

JetBrains describes how to connect AI assistants to YouTrack, including authentication with OAuth or a permanent token, in the documentation of the MCP server for [YouTrack Cloud](https://www.jetbrains.com/help/youtrack/cloud/model-context-protocol-server.html) and [YouTrack Server](https://www.jetbrains.com/help/youtrack/server/model-context-protocol-server.html).

For security reasons, YouTrack only offers tools of apps that are listed in the URL of the MCP server. Add the parameter `customToolPackages` to the URL of your YouTrack MCP server:

```
https://youtrack.example.com/mcp?customToolPackages=helpdesk-auto-reply
```

All built-in YouTrack tools keep working with this URL, so you can replace an existing YouTrack connection instead of adding a second one. If you already use tools of other apps, separate the app names with commas, for example `customToolPackages=other-app,helpdesk-auto-reply`.

**Claude (claude.ai and Claude Desktop):** Open Settings, then Connectors, remove an existing YouTrack connector and add a custom connector with the URL above. Sign in to YouTrack when you are asked to.

**Claude Code:** Create a [permanent token](https://www.jetbrains.com/help/youtrack/server/manage-permanent-token.html) in YouTrack and run:

```
claude mcp add --transport http youtrack "https://youtrack.example.com/mcp?customToolPackages=helpdesk-auto-reply" --header "Authorization: Bearer <token>"
```

**Cursor, VS Code and other clients:** Add the server to the MCP configuration of the client, for example in `mcp.json`:

```json
{
  "mcpServers": {
    "youtrack": {
      "url": "https://youtrack.example.com/mcp?customToolPackages=helpdesk-auto-reply",
      "headers": {
        "Authorization": "Bearer <token>"
      }
    }
  }
}
```

After the app is installed or updated, disconnect and reconnect the assistant, otherwise it doesn't see new tools.

## Sending

- A new ticket is answered when its reporter is not an agent of the project. A ticket gets at most one automatic reply for its creation.
- A customer reply is a new comment by a reporter or by the user who reported the ticket. Comments by agents and by the account that replies are ignored.
- The rule is chosen with the time at which the ticket or the comment arrives. A follow-up for an unanswered ticket is chosen with the time at which it is due.
- One customer gets at most 5 automatic replies per hour across all tickets and projects. This stops loops with auto responders that open a new ticket with every message and limits what a flood of tickets can trigger.
- The summary of the ticket and the name of the customer are inserted as plain text: Markdown, links and mentions in them are not rendered.
- The reply is sent by a scheduled rule of the app that runs every minute, so the customer gets it within about a minute. It is posted as a comment in the name of the selected account, and YouTrack notifies the customer as for every other reply.
- If the account is banned, deleted or no longer an agent of the project at that time, or if the rule was deleted or switched off in the meantime, no reply is sent. The reason is shown in the settings of the project and written to the log of the app. The reply is not sent later.

> [!NOTE]
> Always install updates over the existing app. Deleting the app deletes the settings and the rules of all projects.

## Development

> [!NOTE]
> You need Node.js 24 or newer and npm to install, build, and pack the app.

The app is written in TypeScript throughout: the rules, the HTTP handler and the MCP tools in `src/backend`, the widget in `src/widgets`, the types they share in `src/shared`, and the tests, the build configuration and the CI scripts as well. You can clone this repository and build the app locally. Install the dependencies and build the app using:

```bash
npm install
```

After that, you can run the following command to build the app:

```bash
npm run build
```

`npm run build` type-checks the whole project, compiles the backend to the CommonJS scripts that YouTrack runs, bundles the widget into `dist` and validates the app package. `npm run typecheck` and `npm run lint` run the checks on their own. The unit tests for the schedules, the validation of the settings, the queue and the rules run with Vitest:

```bash
npm test
```

To look at the widget without a YouTrack instance, start the local preview with mocked data and open `http://localhost:5198/preview/index.html`. The query parameters `lang=de`, `dark`, `empty`, `standard`, `error`, `problem` and `fail` switch between the states:

```bash
npm run preview
```

If you want to pack the app for distribution, you can use:

```bash
npm run pack
```

To upload the app to a YouTrack instance, set the host and a permanent token and run the upload:

```bash
export YOUTRACK_HOST="https://youtrack.example.com"
export YOUTRACK_TOKEN="<token>"
npm run upload
```

## Help & Support

If you have any questions or need support, feel free to reach out to us via [e-mail](mailto:support@jj-ideenschmiede.de) or visit our [website](https://www.jj-ideenschmiede.de).
