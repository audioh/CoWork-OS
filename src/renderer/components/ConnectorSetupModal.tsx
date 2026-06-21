import { useEffect, useMemo, useRef, useState } from "react";

export type ConnectorProvider =
  | "salesforce"
  | "jira"
  | "hubspot"
  | "zendesk"
  | "google-workspace"
  | "microsoft-365";

interface ConnectorSetupModalProps {
  provider: ConnectorProvider;
  serverId: string;
  serverName: string;
  initialEnv?: Record<string, string>;
  onClose: () => void;
  onSaved: () => void;
}

interface JiraResource {
  id: string;
  name: string;
  url: string;
  scopes?: string[];
}

type Ms365DeviceCodeUiStatus =
  | "ready"
  | "polling"
  | "pending"
  | "authenticated"
  | "access_denied"
  | "authorization_declined"
  | "expired_token"
  | "bad_verification_code"
  | "network_timeout"
  | "cancelled"
  | "rate_limited"
  | "server_not_found"
  | "unknown";

export function ConnectorSetupModal({
  provider,
  serverId,
  serverName,
  initialEnv = {},
  onClose,
  onSaved,
}: ConnectorSetupModalProps) {
  const [mode, setMode] = useState<"oauth" | "manual" | "device-code">("oauth");
  const [saving, setSaving] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [showDeviceFallback, setShowDeviceFallback] = useState(false);
  const ms365PollTimerRef = useRef<number | null>(null);
  const ms365PollIntervalRef = useRef(5);

  // Salesforce fields
  const [sfClientId, setSfClientId] = useState(initialEnv.SALESFORCE_CLIENT_ID || "");
  const [sfClientSecret, setSfClientSecret] = useState(initialEnv.SALESFORCE_CLIENT_SECRET || "");
  const [sfLoginUrl, setSfLoginUrl] = useState(
    initialEnv.SALESFORCE_LOGIN_URL || "https://login.salesforce.com",
  );
  const [sfScopes, setSfScopes] = useState("api refresh_token");
  const [sfInstanceUrl, setSfInstanceUrl] = useState(initialEnv.SALESFORCE_INSTANCE_URL || "");
  const [sfAccessToken, setSfAccessToken] = useState(initialEnv.SALESFORCE_ACCESS_TOKEN || "");

  // Jira fields
  const [jiraClientId, setJiraClientId] = useState(initialEnv.JIRA_CLIENT_ID || "");
  const [jiraClientSecret, setJiraClientSecret] = useState(initialEnv.JIRA_CLIENT_SECRET || "");
  const [jiraScopes, setJiraScopes] = useState(
    "read:jira-user read:jira-work write:jira-work offline_access",
  );
  const [jiraBaseUrl, setJiraBaseUrl] = useState(initialEnv.JIRA_BASE_URL || "");
  const [jiraEmail, setJiraEmail] = useState(initialEnv.JIRA_EMAIL || "");
  const [jiraApiToken, setJiraApiToken] = useState(initialEnv.JIRA_API_TOKEN || "");
  const [jiraResources, setJiraResources] = useState<JiraResource[]>([]);
  const [selectedJiraResourceId, setSelectedJiraResourceId] = useState("");
  const [jiraOauthTokens, setJiraOauthTokens] = useState<{
    accessToken: string;
    refreshToken?: string;
  } | null>(null);

  // HubSpot fields
  const [hubspotClientId, setHubspotClientId] = useState(initialEnv.HUBSPOT_CLIENT_ID || "");
  const [hubspotClientSecret, setHubspotClientSecret] = useState(
    initialEnv.HUBSPOT_CLIENT_SECRET || "",
  );
  const [hubspotScopes, setHubspotScopes] = useState(
    "crm.objects.contacts.read crm.objects.contacts.write crm.objects.companies.read crm.objects.companies.write crm.objects.deals.read crm.objects.deals.write",
  );
  const [hubspotAccessToken, setHubspotAccessToken] = useState(
    initialEnv.HUBSPOT_ACCESS_TOKEN || "",
  );

  // Zendesk fields
  const [zendeskSubdomain, setZendeskSubdomain] = useState(initialEnv.ZENDESK_SUBDOMAIN || "");
  const [zendeskClientId, setZendeskClientId] = useState(initialEnv.ZENDESK_CLIENT_ID || "");
  const [zendeskClientSecret, setZendeskClientSecret] = useState(
    initialEnv.ZENDESK_CLIENT_SECRET || "",
  );
  const [zendeskScopes, setZendeskScopes] = useState("read write");
  const [zendeskEmail, setZendeskEmail] = useState(initialEnv.ZENDESK_EMAIL || "");
  const [zendeskApiToken, setZendeskApiToken] = useState(initialEnv.ZENDESK_API_TOKEN || "");
  const [zendeskAccessToken, setZendeskAccessToken] = useState(
    initialEnv.ZENDESK_ACCESS_TOKEN || "",
  );

  // Google fields (single Google Workspace MCP connector)
  const [googleClientId, setGoogleClientId] = useState(initialEnv.GOOGLE_CLIENT_ID || "");
  const [googleClientSecret, setGoogleClientSecret] = useState(
    initialEnv.GOOGLE_CLIENT_SECRET || "",
  );
  const [googleAccessToken, setGoogleAccessToken] = useState(initialEnv.GOOGLE_ACCESS_TOKEN || "");
  const [googleRefreshToken, setGoogleRefreshToken] = useState(
    initialEnv.GOOGLE_REFRESH_TOKEN || "",
  );

  // Microsoft 365 fields
  const [ms365ClientId, setMs365ClientId] = useState(initialEnv.MS365_MCP_CLIENT_ID || "");
  const [ms365TenantId, setMs365TenantId] = useState(initialEnv.MS365_MCP_TENANT_ID || "common");
  const [ms365ClientSecret, setMs365ClientSecret] = useState(
    initialEnv.MS365_MCP_CLIENT_SECRET || "",
  );
  const [ms365OrgMode, setMs365OrgMode] = useState(initialEnv.MS365_MCP_ORG_MODE === "true");
  const [ms365DeviceCode, setMs365DeviceCode] = useState<{
    status: Ms365DeviceCodeUiStatus;
    verificationUri: string;
    userCode: string;
    expiresAt: number;
    interval?: number;
    message?: string;
    reused?: boolean;
  } | null>(null);
  const [ms365Polling, setMs365Polling] = useState(false);
  const ms365DeviceCodeActiveRef = useRef(false);

  const isSalesforce = provider === "salesforce";
  const isJira = provider === "jira";
  const isHubSpot = provider === "hubspot";
  const isZendesk = provider === "zendesk";
  const isGoogle = provider === "google-workspace";
  const isMicrosoft365 = provider === "microsoft-365";

  const selectedJiraResource = useMemo(() => {
    if (!selectedJiraResourceId) return null;
    return jiraResources.find((resource) => resource.id === selectedJiraResourceId) || null;
  }, [jiraResources, selectedJiraResourceId]);

  const parseScopes = (value: string) =>
    value
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const clearMs365PollTimer = () => {
    if (ms365PollTimerRef.current !== null) {
      window.clearTimeout(ms365PollTimerRef.current);
      ms365PollTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearMs365PollTimer();
      if (ms365DeviceCodeActiveRef.current) {
        ms365DeviceCodeActiveRef.current = false;
        void window.electronAPI.cancelMs365DeviceCodeAuth({ serverId }).catch(() => {});
      }
    };
  }, []);

  const closeModal = () => {
    if (ms365DeviceCodeActiveRef.current) {
      ms365DeviceCodeActiveRef.current = false;
      clearMs365PollTimer();
      setMs365Polling(false);
      void window.electronAPI.cancelMs365DeviceCodeAuth({ serverId }).catch(() => {});
    }
    onClose();
  };

  const sanitizeEnv = (env: Record<string, string | undefined>): Record<string, string> => {
    const merged: Record<string, string> = { ...initialEnv };
    Object.entries(env).forEach(([key, value]) => {
      if (value === undefined || value === "") {
        delete merged[key];
        return;
      }
      merged[key] = value;
    });
    return merged;
  };

  const reconnectServer = async () => {
    try {
      await window.electronAPI.disconnectMCPServer(serverId);
    } catch {
      // ignore
    }
    await window.electronAPI.connectMCPServer(serverId);
  };

  const saveEnv = async (env: Record<string, string | undefined>) => {
    setSaving(true);
    try {
      const merged = sanitizeEnv(env);
      await window.electronAPI.updateMCPServer(serverId, { env: merged });
      await reconnectServer();
      onSaved();
      onClose();
    } catch (error: Any) {
      setOauthError(error.message || "Failed to save credentials");
    } finally {
      setSaving(false);
    }
  };

  const buildMs365Args = (): string[] => {
    const args = ["-y", "@softeria/ms-365-mcp-server"];
    if (ms365OrgMode) {
      args.push("--org-mode");
    }
    return args;
  };

  const persistMs365Config = async () => {
    const merged = sanitizeEnv({
      MS365_MCP_CLIENT_ID: ms365ClientId,
      MS365_MCP_TENANT_ID: ms365TenantId,
      MS365_MCP_CLIENT_SECRET: ms365ClientSecret,
      MS365_MCP_ORG_MODE: ms365OrgMode ? "true" : undefined,
    });
    await window.electronAPI.updateMCPServer(serverId, {
      command: "npx",
      args: buildMs365Args(),
      env: merged,
    });
  };

  const saveMs365AndClose = async () => {
    setSaving(true);
    setOauthError(null);
    try {
      await persistMs365Config();
      await reconnectServer();
      onSaved();
      onClose();
    } catch (error: Any) {
      setOauthError(error.message || "Failed to save Microsoft 365 settings");
    } finally {
      setSaving(false);
    }
  };

  const handleSalesforceOAuth = async () => {
    setOauthBusy(true);
    setOauthError(null);
    try {
      const result = await window.electronAPI.startConnectorOAuth({
        provider: "salesforce",
        clientId: sfClientId,
        clientSecret: sfClientSecret,
        scopes: parseScopes(sfScopes),
        loginUrl: sfLoginUrl,
      });

      await saveEnv({
        SALESFORCE_ACCESS_TOKEN: result.accessToken,
        SALESFORCE_REFRESH_TOKEN: result.refreshToken || "",
        SALESFORCE_INSTANCE_URL: result.instanceUrl || sfInstanceUrl,
        SALESFORCE_CLIENT_ID: sfClientId,
        SALESFORCE_CLIENT_SECRET: sfClientSecret,
        SALESFORCE_LOGIN_URL: sfLoginUrl,
      });
    } catch (error: Any) {
      setOauthError(error.message || "Salesforce OAuth failed");
    } finally {
      setOauthBusy(false);
    }
  };

  const handleJiraOAuth = async () => {
    setOauthBusy(true);
    setOauthError(null);
    try {
      const result = await window.electronAPI.startConnectorOAuth({
        provider: "jira",
        clientId: jiraClientId,
        clientSecret: jiraClientSecret,
        scopes: parseScopes(jiraScopes),
      });

      const resources = result.resources || [];
      setJiraResources(resources);
      if (resources.length === 0) {
        setOauthError("No Jira sites were returned for this account.");
        return;
      }
      if (resources.length === 1) {
        setSelectedJiraResourceId(resources[0].id);
      }
      if (!result.accessToken) {
        setOauthError("Jira OAuth did not return an access token.");
        return;
      }
      setJiraOauthTokens({ accessToken: result.accessToken, refreshToken: result.refreshToken });
    } catch (error: Any) {
      setOauthError(error.message || "Jira OAuth failed");
    } finally {
      setOauthBusy(false);
    }
  };

  const handleHubSpotOAuth = async () => {
    setOauthBusy(true);
    setOauthError(null);
    try {
      const result = await window.electronAPI.startConnectorOAuth({
        provider: "hubspot",
        clientId: hubspotClientId,
        clientSecret: hubspotClientSecret,
        scopes: parseScopes(hubspotScopes),
      });

      await saveEnv({
        HUBSPOT_ACCESS_TOKEN: result.accessToken,
        HUBSPOT_REFRESH_TOKEN: result.refreshToken || "",
        HUBSPOT_CLIENT_ID: hubspotClientId,
        HUBSPOT_CLIENT_SECRET: hubspotClientSecret,
      });
    } catch (error: Any) {
      setOauthError(error.message || "HubSpot OAuth failed");
    } finally {
      setOauthBusy(false);
    }
  };

  const handleZendeskOAuth = async () => {
    setOauthBusy(true);
    setOauthError(null);
    try {
      const result = await window.electronAPI.startConnectorOAuth({
        provider: "zendesk",
        clientId: zendeskClientId,
        clientSecret: zendeskClientSecret,
        scopes: parseScopes(zendeskScopes),
        subdomain: zendeskSubdomain,
      });

      await saveEnv({
        ZENDESK_SUBDOMAIN: zendeskSubdomain,
        ZENDESK_ACCESS_TOKEN: result.accessToken,
        ZENDESK_REFRESH_TOKEN: result.refreshToken || "",
        ZENDESK_CLIENT_ID: zendeskClientId,
        ZENDESK_CLIENT_SECRET: zendeskClientSecret,
        ZENDESK_EMAIL: "",
        ZENDESK_API_TOKEN: "",
      });
    } catch (error: Any) {
      setOauthError(error.message || "Zendesk OAuth failed");
    } finally {
      setOauthBusy(false);
    }
  };

  const handleGoogleOAuth = async () => {
    setOauthBusy(true);
    setOauthError(null);
    try {
      const result = await window.electronAPI.startConnectorOAuth({
        provider: "google-workspace",
        clientId: googleClientId,
        clientSecret: googleClientSecret,
      });
      await saveEnv({
        GOOGLE_ACCESS_TOKEN: result.accessToken,
        GOOGLE_REFRESH_TOKEN: result.refreshToken || "",
        GOOGLE_CLIENT_ID: googleClientId,
        GOOGLE_CLIENT_SECRET: googleClientSecret,
      });
    } catch (error: Any) {
      setOauthError(error.message || "Google OAuth failed");
    } finally {
      setOauthBusy(false);
    }
  };

  const handleMicrosoft365BrowserSignIn = async () => {
    setOauthBusy(true);
    setOauthError(null);
    setShowDeviceFallback(false);
    try {
      await persistMs365Config();
      await reconnectServer();
      onSaved();
      onClose();
    } catch (error: Any) {
      setOauthError(
        error.message ||
          "Could not start Microsoft 365 interactive sign-in. You can use device-code setup instead.",
      );
      setShowDeviceFallback(true);
    } finally {
      setOauthBusy(false);
    }
  };

  const handleMicrosoft365DeviceCode = async () => {
    setOauthBusy(true);
    setOauthError(null);
    clearMs365PollTimer();
    ms365DeviceCodeActiveRef.current = false;
    setMs365Polling(false);
    setMs365DeviceCode(null);
    try {
      await persistMs365Config();
      const result = await window.electronAPI.startMs365DeviceCodeAuth({
        serverId,
        clientId: ms365ClientId,
        tenantId: ms365TenantId,
      });
      if (result.status === "authenticated") {
        setOauthError(result.message || "Microsoft 365 credentials are already stored.");
        return;
      }
      if (!result.verificationUri || !result.userCode || !result.expiresIn) {
        setOauthError(result.message || "Microsoft did not return device-code setup details. Try again.");
        return;
      }
      setMs365DeviceCode({
        status: "polling",
        verificationUri: result.verificationUri,
        userCode: result.userCode,
        expiresAt: Date.now() + result.expiresIn * 1000,
        interval: result.interval,
        message: result.message,
        reused: result.reused,
      });
      ms365DeviceCodeActiveRef.current = true;
      setMs365Polling(true);
      ms365PollIntervalRef.current = result.interval || 5;
      scheduleMicrosoft365DeviceCodePoll(result.interval || 5);
    } catch (error: Any) {
      setOauthError(error.message || "Microsoft 365 device-code setup failed");
    } finally {
      setOauthBusy(false);
    }
  };

  const scheduleMicrosoft365DeviceCodePoll = (delaySeconds: number) => {
    clearMs365PollTimer();
    ms365PollTimerRef.current = window.setTimeout(() => {
      void pollMicrosoft365DeviceCode();
    }, Math.max(1, delaySeconds) * 1000);
  };

  const pollMicrosoft365DeviceCode = async () => {
    try {
      const result = await window.electronAPI.pollMs365DeviceCodeAuth({ serverId });
      if (result.status === "authenticated") {
        clearMs365PollTimer();
        ms365DeviceCodeActiveRef.current = false;
        setMs365Polling(false);
        setMs365DeviceCode((current) =>
          current
            ? {
                ...current,
                status: "authenticated",
                message: result.message || "Microsoft 365 credentials were stored.",
                reused: result.reused,
              }
            : current,
        );
        await reconnectServer();
        onSaved();
        return;
      }

      if (
        result.status === "pending" ||
        result.status === "rate_limited" ||
        result.status === "network_timeout"
      ) {
        const retryAfterSeconds = result.retryAfterSeconds || ms365PollIntervalRef.current;
        ms365PollIntervalRef.current = retryAfterSeconds;
        setMs365Polling(true);
        setMs365DeviceCode((current) =>
          current
            ? {
                ...current,
                status: result.status,
                message: result.message,
                expiresAt: result.expiresAt || current.expiresAt,
                interval: retryAfterSeconds,
              }
            : current,
        );
        scheduleMicrosoft365DeviceCodePoll(retryAfterSeconds);
        return;
      }

      clearMs365PollTimer();
      ms365DeviceCodeActiveRef.current = false;
      setMs365Polling(false);
      setMs365DeviceCode((current) =>
        current
          ? {
              ...current,
              status: result.status,
              message: result.message || "Microsoft 365 device-code setup stopped.",
              expiresAt: result.expiresAt || current.expiresAt,
            }
          : current,
      );
    } catch (error: Any) {
      clearMs365PollTimer();
      ms365DeviceCodeActiveRef.current = false;
      setMs365Polling(false);
      setOauthError(error.message || "Microsoft 365 device-code polling failed");
    }
  };

  const handleMicrosoft365DeviceCodeCancel = async () => {
    clearMs365PollTimer();
    ms365DeviceCodeActiveRef.current = false;
    setMs365Polling(false);
    try {
      const result = await window.electronAPI.cancelMs365DeviceCodeAuth({ serverId });
      setMs365DeviceCode((current) =>
        current
          ? {
              ...current,
              status: "cancelled",
              message: result.message || "Microsoft 365 device-code setup was cancelled.",
            }
          : current,
      );
    } catch (error: Any) {
      setOauthError(error.message || "Failed to cancel Microsoft 365 device-code setup");
    }
  };

  const handleManualSave = async () => {
    if (isSalesforce) {
      await saveEnv({
        SALESFORCE_INSTANCE_URL: sfInstanceUrl,
        SALESFORCE_ACCESS_TOKEN: sfAccessToken,
        SALESFORCE_REFRESH_TOKEN: "",
      });
    } else if (isJira) {
      await saveEnv({
        JIRA_BASE_URL: jiraBaseUrl,
        JIRA_EMAIL: jiraEmail,
        JIRA_API_TOKEN: jiraApiToken,
        JIRA_ACCESS_TOKEN: "",
        JIRA_REFRESH_TOKEN: "",
        JIRA_CLIENT_ID: "",
        JIRA_CLIENT_SECRET: "",
      });
    } else if (isHubSpot) {
      await saveEnv({
        HUBSPOT_ACCESS_TOKEN: hubspotAccessToken,
        HUBSPOT_REFRESH_TOKEN: "",
      });
    } else if (isZendesk) {
      await saveEnv({
        ZENDESK_SUBDOMAIN: zendeskSubdomain,
        ZENDESK_EMAIL: zendeskEmail,
        ZENDESK_API_TOKEN: zendeskApiToken,
        ZENDESK_ACCESS_TOKEN: zendeskAccessToken,
        ZENDESK_REFRESH_TOKEN: "",
        ZENDESK_CLIENT_ID: "",
        ZENDESK_CLIENT_SECRET: "",
      });
    } else if (isGoogle) {
      await saveEnv({
        GOOGLE_ACCESS_TOKEN: googleAccessToken,
        GOOGLE_REFRESH_TOKEN: googleRefreshToken,
      });
    } else if (isMicrosoft365) {
      await saveMs365AndClose();
    }
  };

  const handleJiraOauthSave = async () => {
    if (!jiraOauthTokens || !selectedJiraResource) {
      setOauthError("Select a Jira site before saving.");
      return;
    }
    const cloudBase = `https://api.atlassian.com/ex/jira/${selectedJiraResource.id}`;
    await saveEnv({
      JIRA_BASE_URL: cloudBase,
      JIRA_ACCESS_TOKEN: jiraOauthTokens.accessToken,
      JIRA_REFRESH_TOKEN: jiraOauthTokens.refreshToken || "",
      JIRA_CLIENT_ID: jiraClientId,
      JIRA_CLIENT_SECRET: jiraClientSecret,
      JIRA_EMAIL: "",
      JIRA_API_TOKEN: "",
    });
  };

  const ms365AdvancedFields = (
    <>
      <div className="settings-field">
        <label>Client Secret (optional)</label>
        <input
          className="settings-input"
          type="password"
          value={ms365ClientSecret}
          onChange={(e) => setMs365ClientSecret(e.target.value)}
          placeholder="Only for confidential-client deployments"
        />
        <p className="settings-hint">
          Leave blank for the default device-code sign-in. Stored as a secure value and never
          displayed back.
        </p>
      </div>
      <div className="settings-field">
        <label className="connector-checkbox-label">
          <input
            type="checkbox"
            checked={ms365OrgMode}
            onChange={(e) => setMs365OrgMode(e.target.checked)}
          />
          <span>Organization mode (Teams, SharePoint, shared mailboxes)</span>
        </label>
        <p className="settings-hint">
          Adds --org-mode when the connector starts. Enable for work/school organization features;
          tenant-admin consent may be required.
        </p>
      </div>
    </>
  );

  return (
    <div className="mcp-modal-overlay" onClick={closeModal}>
      <div className="mcp-modal connector-setup-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mcp-modal-header">
          <div className="registry-details-title">
            <h3>{serverName} Setup</h3>
          </div>
          <button className="mcp-modal-close" onClick={closeModal}>
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="mcp-modal-content">
          <div className="settings-field">
            <label>Setup Method</label>
            <div className="connector-mode-toggle">
              <button
                className={`button-small ${mode === "oauth" ? "button-primary" : "button-secondary"}`}
                onClick={() => setMode("oauth")}
              >
                {isMicrosoft365 ? "Default sign-in" : "OAuth"}
              </button>
              {isMicrosoft365 && (
                <button
                  className={`button-small ${mode === "device-code" ? "button-primary" : "button-secondary"}`}
                  onClick={() => setMode("device-code")}
                >
                  Device code
                </button>
              )}
              {!isMicrosoft365 && (
                <button
                  className={`button-small ${mode === "manual" ? "button-primary" : "button-secondary"}`}
                  onClick={() => setMode("manual")}
                >
                  Manual Token
                </button>
              )}
            </div>
          </div>

          {mode === "oauth" && isMicrosoft365 && (
            <>
              <p className="settings-hint">
                Default setup starts the Microsoft 365 connector and uses its existing interactive
                sign-in behavior. Choose device code only when browser sign-in is unavailable.
              </p>
              <div className="settings-field">
                <label>Client ID</label>
                <input
                  className="settings-input"
                  value={ms365ClientId}
                  onChange={(e) => setMs365ClientId(e.target.value)}
                  placeholder="Configured Microsoft Entra app client ID"
                />
              </div>
              <div className="settings-field">
                <label>Tenant</label>
                <input
                  className="settings-input"
                  value={ms365TenantId}
                  onChange={(e) => setMs365TenantId(e.target.value)}
                  placeholder="common, consumers, or tenant ID"
                />
              </div>
              {ms365AdvancedFields}
              <div className="connector-setup-actions">
                <button
                  className="button-primary"
                  onClick={handleMicrosoft365BrowserSignIn}
                  disabled={oauthBusy || saving}
                >
                  {oauthBusy ? "Starting..." : "Start default sign-in"}
                </button>
              </div>
              {showDeviceFallback && (
                <div className="connector-setup-actions">
                  <button className="button-secondary" onClick={() => setMode("device-code")}>
                    Use device-code setup
                  </button>
                </div>
              )}
            </>
          )}

          {mode === "device-code" && isMicrosoft365 && (
            <>
              <p className="settings-hint">
                Use this path when browser-based sign-in cannot launch. CoWork shows only the
                Microsoft verification URL and user code; token material is never displayed here.
              </p>
              <div className="settings-field">
                <label>Client ID</label>
                <input
                  className="settings-input"
                  value={ms365ClientId}
                  onChange={(e) => setMs365ClientId(e.target.value)}
                  placeholder="Configured Microsoft Entra app client ID"
                />
              </div>
              <div className="settings-field">
                <label>Tenant</label>
                <input
                  className="settings-input"
                  value={ms365TenantId}
                  onChange={(e) => setMs365TenantId(e.target.value)}
                  placeholder="common, consumers, or tenant ID"
                />
              </div>
              {ms365AdvancedFields}
              <div className="connector-setup-actions">
                <button
                  className="button-primary"
                  onClick={handleMicrosoft365DeviceCode}
                  disabled={oauthBusy || !ms365ClientId.trim()}
                >
                  {oauthBusy ? "Requesting code..." : "Get device code"}
                </button>
              </div>
              {ms365DeviceCode && (
                <div className="connector-device-code-panel">
                  <div className="settings-field">
                    <label>Verification URL</label>
                    <a
                      href={ms365DeviceCode.verificationUri}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {ms365DeviceCode.verificationUri}
                    </a>
                  </div>
                  <div className="settings-field">
                    <label>Device code</label>
                    <code>{ms365DeviceCode.userCode}</code>
                  </div>
                  <div className="settings-field">
                    <label>Status</label>
                    <span>
                      {ms365DeviceCode.status === "polling"
                        ? "Waiting for Microsoft sign-in"
                        : ms365DeviceCode.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="settings-hint">
                    {ms365DeviceCode.message ? `${ms365DeviceCode.message} ` : ""}
                    Open the verification URL, enter this code, and complete Microsoft sign-in.
                    Only enter this code if you started this setup, and never share device codes with
                    anyone.
                    This code expires at {new Date(ms365DeviceCode.expiresAt).toLocaleTimeString()}.
                    {ms365Polling && ms365DeviceCode.interval
                      ? ` CoWork checks completion about every ${ms365DeviceCode.interval} seconds.`
                      : ""}
                  </p>
                  <div className="connector-setup-actions">
                    <button
                      className="button-secondary"
                      onClick={handleMicrosoft365DeviceCodeCancel}
                      disabled={!ms365Polling}
                    >
                      {ms365Polling ? "Cancel device-code setup" : "Device-code setup stopped"}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {mode === "oauth" && isSalesforce && (
            <>
              <div className="settings-field">
                <label>Client ID</label>
                <input
                  className="settings-input"
                  value={sfClientId}
                  onChange={(e) => setSfClientId(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Client Secret</label>
                <input
                  className="settings-input"
                  type="password"
                  value={sfClientSecret}
                  onChange={(e) => setSfClientSecret(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Login URL</label>
                <input
                  className="settings-input"
                  value={sfLoginUrl}
                  onChange={(e) => setSfLoginUrl(e.target.value)}
                />
                <p className="settings-hint">Use https://test.salesforce.com for sandbox orgs.</p>
              </div>
              <div className="settings-field">
                <label>Scopes</label>
                <input
                  className="settings-input"
                  value={sfScopes}
                  onChange={(e) => setSfScopes(e.target.value)}
                />
              </div>
              <p className="settings-hint">Redirect URI: http://127.0.0.1:18765/oauth/callback</p>
              <div className="connector-setup-actions">
                <button
                  className="button-primary"
                  onClick={handleSalesforceOAuth}
                  disabled={oauthBusy || !sfClientId || !sfClientSecret}
                >
                  {oauthBusy ? "Authorizing..." : "Authorize Salesforce"}
                </button>
              </div>
            </>
          )}

          {mode === "oauth" && isJira && (
            <>
              <div className="settings-field">
                <label>Client ID</label>
                <input
                  className="settings-input"
                  value={jiraClientId}
                  onChange={(e) => setJiraClientId(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Client Secret</label>
                <input
                  className="settings-input"
                  type="password"
                  value={jiraClientSecret}
                  onChange={(e) => setJiraClientSecret(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Scopes</label>
                <input
                  className="settings-input"
                  value={jiraScopes}
                  onChange={(e) => setJiraScopes(e.target.value)}
                />
              </div>
              <p className="settings-hint">Redirect URI: http://127.0.0.1:18765/oauth/callback</p>
              <div className="connector-setup-actions">
                <button
                  className="button-primary"
                  onClick={handleJiraOAuth}
                  disabled={oauthBusy || !jiraClientId || !jiraClientSecret}
                >
                  {oauthBusy ? "Authorizing..." : "Authorize Jira"}
                </button>
              </div>

              {jiraResources.length > 0 && (
                <div className="settings-field">
                  <label>Select Jira Site</label>
                  <select
                    className="settings-input"
                    value={selectedJiraResourceId}
                    onChange={(e) => setSelectedJiraResourceId(e.target.value)}
                  >
                    <option value="">Choose a site</option>
                    {jiraResources.map((resource) => (
                      <option key={resource.id} value={resource.id}>
                        {resource.name} ({resource.url})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {jiraOauthTokens && (
                <div className="connector-setup-actions">
                  <button
                    className="button-primary"
                    onClick={handleJiraOauthSave}
                    disabled={!selectedJiraResourceId || saving}
                  >
                    {saving ? "Saving..." : "Save Jira Connection"}
                  </button>
                </div>
              )}
            </>
          )}

          {mode === "oauth" && isHubSpot && (
            <>
              <div className="settings-field">
                <label>Client ID</label>
                <input
                  className="settings-input"
                  value={hubspotClientId}
                  onChange={(e) => setHubspotClientId(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Client Secret</label>
                <input
                  className="settings-input"
                  type="password"
                  value={hubspotClientSecret}
                  onChange={(e) => setHubspotClientSecret(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Scopes</label>
                <input
                  className="settings-input"
                  value={hubspotScopes}
                  onChange={(e) => setHubspotScopes(e.target.value)}
                />
              </div>
              <p className="settings-hint">Redirect URI: http://127.0.0.1:18765/oauth/callback</p>
              <div className="connector-setup-actions">
                <button
                  className="button-primary"
                  onClick={handleHubSpotOAuth}
                  disabled={oauthBusy || !hubspotClientId || !hubspotClientSecret}
                >
                  {oauthBusy ? "Authorizing..." : "Authorize HubSpot"}
                </button>
              </div>
            </>
          )}

          {mode === "oauth" && isZendesk && (
            <>
              <div className="settings-field">
                <label>Subdomain</label>
                <input
                  className="settings-input"
                  value={zendeskSubdomain}
                  onChange={(e) => setZendeskSubdomain(e.target.value)}
                  placeholder="your-company"
                />
              </div>
              <div className="settings-field">
                <label>Client ID</label>
                <input
                  className="settings-input"
                  value={zendeskClientId}
                  onChange={(e) => setZendeskClientId(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Client Secret</label>
                <input
                  className="settings-input"
                  type="password"
                  value={zendeskClientSecret}
                  onChange={(e) => setZendeskClientSecret(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Scopes</label>
                <input
                  className="settings-input"
                  value={zendeskScopes}
                  onChange={(e) => setZendeskScopes(e.target.value)}
                />
              </div>
              <p className="settings-hint">Redirect URI: http://127.0.0.1:18765/oauth/callback</p>
              <div className="connector-setup-actions">
                <button
                  className="button-primary"
                  onClick={handleZendeskOAuth}
                  disabled={
                    oauthBusy || !zendeskClientId || !zendeskClientSecret || !zendeskSubdomain
                  }
                >
                  {oauthBusy ? "Authorizing..." : "Authorize Zendesk"}
                </button>
              </div>
            </>
          )}

          {mode === "oauth" && isGoogle && (
            <>
              <div className="settings-field">
                <label>Client ID</label>
                <input
                  className="settings-input"
                  value={googleClientId}
                  onChange={(e) => setGoogleClientId(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Client Secret</label>
                <input
                  className="settings-input"
                  type="password"
                  value={googleClientSecret}
                  onChange={(e) => setGoogleClientSecret(e.target.value)}
                />
              </div>
              <p className="settings-hint">
                Create credentials at console.cloud.google.com. Redirect URI:
                http://127.0.0.1:18765/oauth/callback
              </p>
              <div className="connector-setup-actions">
                <button
                  className="button-primary"
                  onClick={handleGoogleOAuth}
                  disabled={oauthBusy || !googleClientId || !googleClientSecret}
                >
                  {oauthBusy ? "Authorizing..." : `Authorize ${serverName}`}
                </button>
              </div>
            </>
          )}

          {mode === "manual" && isSalesforce && (
            <>
              <div className="settings-field">
                <label>Instance URL</label>
                <input
                  className="settings-input"
                  value={sfInstanceUrl}
                  onChange={(e) => setSfInstanceUrl(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Access Token</label>
                <textarea
                  className="settings-textarea"
                  rows={3}
                  value={sfAccessToken}
                  onChange={(e) => setSfAccessToken(e.target.value)}
                />
              </div>
              <div className="connector-setup-actions">
                <button
                  className="button-primary"
                  onClick={handleManualSave}
                  disabled={!sfInstanceUrl || !sfAccessToken || saving}
                >
                  {saving ? "Saving..." : "Save Salesforce Credentials"}
                </button>
              </div>
            </>
          )}

          {mode === "manual" && isJira && (
            <>
              <div className="settings-field">
                <label>Base URL</label>
                <input
                  className="settings-input"
                  value={jiraBaseUrl}
                  onChange={(e) => setJiraBaseUrl(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Email</label>
                <input
                  className="settings-input"
                  value={jiraEmail}
                  onChange={(e) => setJiraEmail(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>API Token</label>
                <textarea
                  className="settings-textarea"
                  rows={3}
                  value={jiraApiToken}
                  onChange={(e) => setJiraApiToken(e.target.value)}
                />
              </div>
              <div className="connector-setup-actions">
                <button
                  className="button-primary"
                  onClick={handleManualSave}
                  disabled={!jiraBaseUrl || !jiraEmail || !jiraApiToken || saving}
                >
                  {saving ? "Saving..." : "Save Jira Credentials"}
                </button>
              </div>
            </>
          )}

          {mode === "manual" && isHubSpot && (
            <>
              <div className="settings-field">
                <label>Access Token</label>
                <textarea
                  className="settings-textarea"
                  rows={3}
                  value={hubspotAccessToken}
                  onChange={(e) => setHubspotAccessToken(e.target.value)}
                />
              </div>
              <div className="connector-setup-actions">
                <button
                  className="button-primary"
                  onClick={handleManualSave}
                  disabled={!hubspotAccessToken || saving}
                >
                  {saving ? "Saving..." : "Save HubSpot Credentials"}
                </button>
              </div>
            </>
          )}

          {mode === "manual" && isZendesk && (
            <>
              <div className="settings-field">
                <label>Subdomain</label>
                <input
                  className="settings-input"
                  value={zendeskSubdomain}
                  onChange={(e) => setZendeskSubdomain(e.target.value)}
                  placeholder="your-company"
                />
              </div>
              <div className="settings-field">
                <label>Email</label>
                <input
                  className="settings-input"
                  value={zendeskEmail}
                  onChange={(e) => setZendeskEmail(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>API Token</label>
                <textarea
                  className="settings-textarea"
                  rows={3}
                  value={zendeskApiToken}
                  onChange={(e) => setZendeskApiToken(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Access Token (optional)</label>
                <textarea
                  className="settings-textarea"
                  rows={3}
                  value={zendeskAccessToken}
                  onChange={(e) => setZendeskAccessToken(e.target.value)}
                />
              </div>
              <div className="connector-setup-actions">
                <button
                  className="button-primary"
                  onClick={handleManualSave}
                  disabled={!zendeskSubdomain || !zendeskEmail || !zendeskApiToken || saving}
                >
                  {saving ? "Saving..." : "Save Zendesk Credentials"}
                </button>
              </div>
            </>
          )}

          {mode === "manual" && isGoogle && (
            <>
              <div className="settings-field">
                <label>Access Token</label>
                <textarea
                  className="settings-textarea"
                  rows={3}
                  value={googleAccessToken}
                  onChange={(e) => setGoogleAccessToken(e.target.value)}
                />
              </div>
              <div className="settings-field">
                <label>Refresh Token (optional)</label>
                <textarea
                  className="settings-textarea"
                  rows={3}
                  value={googleRefreshToken}
                  onChange={(e) => setGoogleRefreshToken(e.target.value)}
                />
              </div>
              <div className="connector-setup-actions">
                <button
                  className="button-primary"
                  onClick={handleManualSave}
                  disabled={!googleAccessToken || saving}
                >
                  {saving ? "Saving..." : `Save ${serverName} Credentials`}
                </button>
              </div>
            </>
          )}

          {oauthError && (
            <div className="mcp-server-error">
              <span className="mcp-error-icon">⚠</span>
              {oauthError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
