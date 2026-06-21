# Microsoft 365 Connector

## Overview

The Microsoft 365 connector gives CoWork access to Microsoft Graph through the `@softeria/ms-365-mcp-server` MCP server. It runs over stdio with:

```bash
npx -y @softeria/ms-365-mcp-server
```

The built-in registry is pre-configured for the company's own Microsoft Entra app registration in the company tenant. Sign-in is single-tenant by design: only company Microsoft work/school accounts can complete authentication, and personal Microsoft accounts or accounts from other organizations are rejected intentionally. Teams, SharePoint, shared mailbox, organization, and work/school-only tools may require organization mode and tenant-admin approval for the requested Graph permissions.

## Prerequisites

- Node.js 20 or newer.
- A company Microsoft 365 work/school account in the configured company tenant.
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

The default configuration uses the company's own Microsoft Entra app registration and company tenant. No client secret is needed for the default device-code flow.

For a different company deployment, set:

| Variable | Required | Description |
|----------|----------|-------------|
| `MS365_MCP_CLIENT_ID` | Yes | Application client ID from the company's Microsoft Entra app registration. |
| `MS365_MCP_TENANT_ID` | Yes | Company tenant ID or tenant domain. The built-in company fork uses a single-tenant authority; do not use `common`, `organizations`, or `consumers` for this deployment. |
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

The built-in company configuration is restricted to the company tenant. Use a company Microsoft 365 work/school account when completing the device-code flow; personal Microsoft accounts and accounts from other organizations are expected to fail.

1. Enable and start the Microsoft 365 connector.
2. Ask the agent to run the connector's `login` tool.
3. Open the Microsoft URL returned by the tool.
4. Enter the displayed device code.
5. Finish the Microsoft sign-in and consent flow in the browser.
6. Run `verify-login` if you want to confirm the cached token before using other tools.

Tokens are cached by the server using the OS credential store when available, with file storage as a fallback. To sign in again, run the `login` tool again. To clear local credentials, use the server's logout flow.

### In-app device-code setup (no-browser alternative)

The connector setup screen (**Settings > Connectors**) offers two ways to authenticate Microsoft 365:

- **Default sign-in** (the default in-app path): an interactive sign-in that opens Microsoft in a browser. Use this whenever a browser is available.
- **Device code**: a no-browser alternative. Choose **Device code** when the default sign-in cannot launch a browser — for example on headless, remote, locked-down, or otherwise browser-constrained machines. If the default sign-in fails, CoWork also shows a **Use device-code setup** shortcut.

With device-code setup, CoWork displays only a Microsoft **verification URL** and a short **user code**; token material is never shown in the app. To complete it:

1. Select **Device code**, confirm the client ID and tenant, then choose **Get device code**.
2. On any device that has a browser, open the displayed verification URL.
3. Enter the displayed user code, then finish Microsoft sign-in and consent.
4. CoWork polls Microsoft and stores credentials automatically once you approve. The displayed code **expires** after a few minutes; if it lapses, start setup again to get a new code.

**Security:** Only enter a device code that you started yourself in CoWork, and never share a device code with anyone. A code combined with the verification URL can grant access to your account. If you receive a code you did not request, do not enter it.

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

Confirm **Allow public client flows** is enabled in the company Microsoft Entra app registration. Device-code flow is a public-client flow and does not use a client secret.

### Tenant mismatch or wrong account

Check `MS365_MCP_TENANT_ID`. This company fork is single-tenant by design, so the tenant must match the company Microsoft 365 account used during sign-in. If a personal Microsoft account or another organization's account is used, Microsoft should reject login.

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
