# Microsoft 365 MCP Connector

This connector entry uses Softeria's Microsoft 365 MCP server:

```bash
npx -y @softeria/ms-365-mcp-server
```

It authenticates with Microsoft device-code flow by default. Users run the connector's `login` tool, open the Microsoft URL, enter the displayed code, and complete sign-in in the browser. This company fork is pre-configured for the company's own Microsoft Entra app registration in the company tenant via `MS365_MCP_CLIENT_ID` and `MS365_MCP_TENANT_ID`. Sign-in is single-tenant by design: company Microsoft work/school accounts are accepted, while personal Microsoft accounts and accounts from other organizations are rejected intentionally.

For setup, configuration, available tools, and troubleshooting, see the full guide: [Microsoft 365 Connector](../../docs/microsoft-365-connector.md).
