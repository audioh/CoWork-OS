# Microsoft 365 Connector

## Overview

The Microsoft 365 connector gives CoWork access to Microsoft Graph through the `@softeria/ms-365-mcp-server` MCP server. It runs over stdio with:

```bash
npx -y @softeria/ms-365-mcp-server
```

The built-in registry includes a Softeria-provided Azure app by default, so most users can enable the connector and sign in without creating Azure credentials. Teams, SharePoint, shared mailbox, organization, and work/school-only tools may require organization mode and tenant-admin approval for the requested Graph permissions.

## Prerequisites

- Node.js 20 or newer.
- A Microsoft account or Microsoft 365 work/school account.
- Access to CoWork **Settings > Connectors > Browse Registry**.
- For organization features, a tenant configuration that allows the required Microsoft Graph delegated permissions.

## Installation

1. Open **Settings > Connectors > Browse Registry**.
2. Find **Microsoft 365**.
3. Enable the connector.
4. Keep the default command and args unless you need a custom deployment:

```json
{
  "command": "npx",
  "args": ["-y", "@softeria/ms-365-mcp-server"]
}
```

The connector starts disabled when seeded into a fresh settings file. Enable it only for users or workspaces that should have Microsoft 365 access.

## Configuration

The default configuration uses the Softeria Azure app. No client secret is needed for the default device-code flow.

To use your own Azure app registration, set:

| Variable | Required | Description |
|----------|----------|-------------|
| `MS365_MCP_CLIENT_ID` | Yes | Application client ID from your Microsoft Entra app registration. |
| `MS365_MCP_TENANT_ID` | Yes | Tenant ID, tenant domain, `common`, `organizations`, or `consumers`, depending on your account policy. |
| `MS365_MCP_CLIENT_SECRET` | No | Optional for confidential-client or HTTP deployments. Not needed for stdio device-code login. |

Optional server controls from the package include:

| Variable or flag | Description |
|------------------|-------------|
| `MS365_MCP_ORG_MODE=true` or `--org-mode` | Enables organization/work features such as Teams, SharePoint, shared mailboxes, users, and presence. |
| `MS365_MCP_ALLOWED_SCOPES` or `--allowed-scopes` | Limits the exposed tools to Graph scopes covered by the allowlist. |
| `MS365_MCP_OUTPUT_FORMAT=toon` or `--toon` | Uses the experimental TOON output format to reduce token usage. |
| `MS365_MCP_TOKEN_CACHE_PATH` | Persists the token cache at a stable path when OS credential storage is unavailable. |
| `MS365_MCP_SELECTED_ACCOUNT_PATH` | Persists selected-account metadata at a stable path. |

## Signing In

Authentication uses Microsoft device-code flow by default.

1. Enable and start the Microsoft 365 connector.
2. Ask the agent to run the connector's `login` tool.
3. Open the Microsoft URL returned by the tool.
4. Enter the displayed device code.
5. Finish the Microsoft sign-in and consent flow in the browser.
6. Run `verify-login` if you want to confirm the cached token before using other tools.

Tokens are cached by the server using the OS credential store when available, with file storage as a fallback. To sign in again, run the `login` tool again. To clear local credentials, use the server's logout flow.

## Available Tools

The package exposes Microsoft Graph-backed tools across these areas:

- **Email / Outlook**: list, read, search, create, send, move, and manage mail messages where the signed-in account has permission.
- **Calendar**: list calendars and events, read event details, and use calendar operations allowed by granted scopes.
- **OneDrive / Files**: list drives, list files, read metadata, and download file content where permitted.
- **Excel**: read workbook, worksheet, table, range, and related workbook data.
- **OneNote**: access notebooks, sections, pages, and page content.
- **To Do / Planner**: read and manage task-oriented Microsoft 365 data when enabled.
- **Contacts and profile**: read profile, people, and contact data.
- **Search**: use Microsoft Graph-backed search endpoints.
- **Teams, chats, meetings, transcripts, SharePoint, shared mailboxes, users, presence, and virtual events**: available for work/school accounts when organization mode is enabled and the tenant permits the required scopes.

The server supports tool presets such as `mail`, `calendar`, `files`, `personal`, `work`, `excel`, `contacts`, `tasks`, `onenote`, `search`, `users`, `outlook`, `onedrive`, `teams`, and `all`. Use the package's `--list-presets` and `--list-permissions` commands to inspect the exact tools and Graph permissions for a deployment.

## Troubleshooting

### Device-code sign-in fails immediately

If you use a custom Azure app, confirm **Allow public client flows** is enabled in the Microsoft Entra app registration. Device-code flow is a public-client flow and does not use a client secret.

### Tenant mismatch or wrong account

Check `MS365_MCP_TENANT_ID`. A work tenant, `organizations`, `common`, and `consumers` can produce different authority behavior. If the tenant does not match the account you sign in with, Microsoft may reject login or issue tokens that cannot refresh correctly.

### Tokens expire or tools start returning auth errors

Run the connector's `login` tool again. If the local cache is stale or points at the wrong account, log out first and then run `login`.

### Missing Graph permissions

Microsoft Graph permissions must match the tools you expose. Common delegated permissions include:

- `User.Read`
- `Mail.Read`, `Mail.ReadWrite`, `Mail.Send`
- `Calendars.Read`, `Calendars.ReadWrite`
- `Files.Read`, `Files.ReadWrite`
- `Contacts.Read`
- `Tasks.Read`, `Tasks.ReadWrite`

Organization features may need additional scopes such as Teams, SharePoint, users, presence, online meetings, or shared mailbox permissions. Run:

```bash
npx -y @softeria/ms-365-mcp-server --list-permissions
npx -y @softeria/ms-365-mcp-server --org-mode --list-permissions
```

Use the output for tenant-admin pre-approval and admin consent.

### Work/school features are missing

Start the connector with organization mode enabled:

```json
{
  "args": ["-y", "@softeria/ms-365-mcp-server", "--org-mode"]
}
```

Organization mode must be enabled when the server starts.

## Related Resources

- Package: [@softeria/ms-365-mcp-server on npm](https://www.npmjs.com/package/@softeria/ms-365-mcp-server)
- Source and full documentation: [Softeria/ms-365-mcp-server on GitHub](https://github.com/Softeria/ms-365-mcp-server)
- Microsoft Graph permissions reference: [Microsoft Graph permissions reference](https://learn.microsoft.com/graph/permissions-reference)
- Connector catalog: [Enterprise Connectors](enterprise-connectors.md)
