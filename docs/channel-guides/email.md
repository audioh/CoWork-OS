# Email User Guide

Email is best for asynchronous task intake, long-form requests, filtered automation, and attachment-heavy workflows.

## Best For

- Users who prefer email to chat.
- Long task descriptions with attachments.
- Subject-filtered task intake.
- Sender/domain allowlisted automation.
- Recurring mailbox summaries and triage.

## Key Features

- IMAP/SMTP support for many providers.
- Provider presets.
- Microsoft OAuth for Microsoft 365 work accounts and Outlook.com-family personal accounts.
- Reply threading.
- Sender/domain allowlists.
- Subject filters.
- Attachment ingestion.
- LOOM protocol support where configured.

## Daily Workflow

Send one task per thread when possible:

```text
Subject: [CoWork] Review vendor proposal

Please summarize the attached proposal, list risks, and draft three negotiation points.
```

Use clear subject prefixes and include the desired final output.

## Best Practices

- Use a dedicated subject prefix such as `[CoWork]`.
- Configure allowed senders or domains.
- Keep one request per email thread.
- Attach relevant files directly.
- Include workspace or project context in the email.
- Use scheduled mailbox summaries for recurring workflows.

## Microsoft 365 Work Account OAuth

Microsoft 365 work accounts use Microsoft Graph OAuth. They no longer use passwords, Basic Auth, or app passwords.

1. In Microsoft Entra admin center, create an app registration for CoWork.
2. Configure the app as a public/native client that uses PKCE.
3. Add the loopback redirect URI `http://localhost` under the **Mobile and desktop applications** platform.
4. Grant delegated Microsoft Graph `Mail.ReadWrite`. If sending is enabled, also grant delegated `Mail.Send`.
5. Use tenant `organizations` for Microsoft 365 work accounts. Use `common` only when one app registration must support both work and personal Microsoft accounts.
6. Ask an organization admin to pre-consent when the tenant requires admin approval for delegated Graph permissions.
7. In CoWork, choose the **Microsoft 365** preset, enter the **Application (client) ID**, leave **Client Secret** empty for the public/native client, and connect the account.

## Outlook.com Personal Account OAuth

Outlook.com, Hotmail, Live, and MSN personal accounts use Microsoft OAuth with tenant `consumers`. Use a Microsoft Entra app registration that allows personal Microsoft accounts, add the same `http://localhost` loopback redirect URI, and leave **Client Secret** empty for the public/native PKCE client.

## Watch-Outs

- Email is slower than real-time chat because it uses polling.
- Authentication requirements vary by provider.
- Avoid broad open sender policies.
- Microsoft 365 work accounts and Outlook.com personal accounts require Microsoft OAuth rather than password auth.

## Related Docs

- [Channel Integrations](../channels.md#email)
- [Inbox Agent](../inbox-agent.md)
- [Gateway User Guide](../gateway-user-guide.md)
