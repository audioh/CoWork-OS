# Microsoft 365 MCP Connector

This connector entry uses Softeria's Microsoft 365 MCP server:

```bash
npx -y @softeria/ms-365-mcp-server
```

It authenticates with Microsoft device-code flow by default. Users run the connector's `login` tool, open the Microsoft URL, enter the displayed code, and complete sign-in in the browser. The built-in CoWork registry provides a default Softeria Azure app; advanced deployments can supply a custom app with `MS365_MCP_CLIENT_ID` and `MS365_MCP_TENANT_ID`.

For setup, configuration, available tools, and troubleshooting, see the full guide: [Microsoft 365 Connector](../../docs/microsoft-365-connector.md).
