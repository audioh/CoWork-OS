import { MCPSettingsManager } from "../settings";

const DEFAULT_DEVICE_CODE_INTERVAL_SECONDS = 5;
const SLOW_DOWN_INCREMENT_SECONDS = 5;
const DEFAULT_MS365_DEVICE_CODE_SCOPES = [
  "offline_access",
  "User.Read",
  "Mail.Read",
  "Calendars.Read",
  "Files.Read.All",
];

type DeviceCodeFailureCode =
  | "access_denied"
  | "authorization_declined"
  | "expired_token"
  | "bad_verification_code"
  | "network_timeout"
  | "cancelled"
  | "rate_limited"
  | "server_not_found"
  | "unknown";

export type Ms365DeviceCodeStatus =
  | "ready"
  | "pending"
  | "authenticated"
  | DeviceCodeFailureCode;

export interface Ms365DeviceCodeRequest {
  serverId?: string;
  clientId?: string;
  clientSecret?: string;
  tenantId?: string;
  scopes?: string[];
}

export interface Ms365DeviceCodeStartResult {
  status: "ready" | "authenticated";
  serverId: string;
  verificationUri?: string;
  userCode?: string;
  expiresIn?: number;
  interval?: number;
  message?: string;
  reused?: boolean;
}

export interface Ms365DeviceCodePollResult {
  status: Exclude<Ms365DeviceCodeStatus, "ready">;
  serverId: string;
  message?: string;
  retryAfterSeconds?: number;
  expiresAt?: number;
  reused?: boolean;
}

interface DeviceCodeResponse {
  device_code?: string;
  user_code?: string;
  verification_uri?: string;
  verification_url?: string;
  expires_in?: number;
  interval?: number;
  message?: string;
  error?: string;
  error_description?: string;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface ActiveFlow {
  serverId: string;
  deviceCode: string;
  clientId: string;
  clientSecret?: string;
  tenantId: string;
  scopes: string[];
  intervalSeconds: number;
  expiresAt: number;
  cancelled: boolean;
}

export class Ms365DeviceCodeAuth {
  private static activeFlows = new Map<string, ActiveFlow>();

  static async start(request: Ms365DeviceCodeRequest): Promise<Ms365DeviceCodeStartResult> {
    const serverId = request.serverId || "ms-365";
    const server = MCPSettingsManager.getServer(serverId);
    if (!server) {
      return {
        status: "ready",
        serverId,
        message: "Microsoft 365 connector is not installed.",
      };
    }

    const env = server.env || {};
    if (hasReusableCredentials(env)) {
      return {
        status: "authenticated",
        serverId,
        message: "Microsoft 365 credentials are already stored.",
        reused: true,
      };
    }

    const clientId = firstNonEmpty(request.clientId, env.MS365_MCP_CLIENT_ID);
    const tenantId = firstNonEmpty(request.tenantId, env.MS365_MCP_TENANT_ID) || "common";
    const clientSecret = firstNonEmpty(request.clientSecret, env.MS365_MCP_CLIENT_SECRET);
    if (!clientId) {
      return {
        status: "ready",
        serverId,
        message:
          "Microsoft 365 device-code setup needs a client ID or the Softeria default app configured.",
      };
    }

    const scopes = normalizeScopes(request.scopes);
    const response = await postForm<DeviceCodeResponse>(deviceCodeUrl(tenantId), {
      client_id: clientId,
      scope: scopes.join(" "),
    });

    if (response.error) {
      return {
        status: "ready",
        serverId,
        message: readableProviderError(response),
      };
    }

    if (!response.device_code || !response.user_code) {
      return {
        status: "ready",
        serverId,
        message: "Microsoft did not return a device code. Try starting setup again.",
      };
    }

    const expiresIn = positiveNumber(response.expires_in) ?? 900;
    const interval = positiveNumber(response.interval) ?? DEFAULT_DEVICE_CODE_INTERVAL_SECONDS;
    const expiresAt = Date.now() + expiresIn * 1000;

    this.activeFlows.set(serverId, {
      serverId,
      deviceCode: response.device_code,
      clientId,
      clientSecret,
      tenantId,
      scopes,
      intervalSeconds: interval,
      expiresAt,
      cancelled: false,
    });

    return {
      status: "ready",
      serverId,
      verificationUri: response.verification_uri || response.verification_url,
      userCode: response.user_code,
      expiresIn,
      interval,
      message: response.message,
    };
  }

  static cancel(serverId = "ms-365"): Ms365DeviceCodePollResult {
    const flow = this.activeFlows.get(serverId);
    if (flow) {
      flow.cancelled = true;
      this.activeFlows.delete(serverId);
    }
    return {
      status: "cancelled",
      serverId,
      message: "Microsoft 365 device-code setup was cancelled.",
    };
  }

  static async poll(serverId = "ms-365"): Promise<Ms365DeviceCodePollResult> {
    const flow = this.activeFlows.get(serverId);
    if (!flow) {
      return {
        status: "expired_token",
        serverId,
        message: "Microsoft 365 device-code setup is not active. Start setup again.",
      };
    }

    if (flow.cancelled) {
      this.activeFlows.delete(serverId);
      return {
        status: "cancelled",
        serverId,
        message: "Microsoft 365 device-code setup was cancelled.",
      };
    }

    if (Date.now() >= flow.expiresAt) {
      this.activeFlows.delete(serverId);
      return {
        status: "expired_token",
        serverId,
        message: "The Microsoft 365 device code expired. Start setup again.",
      };
    }

    try {
      const response = await postForm<TokenResponse>(tokenUrl(flow.tenantId), {
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        client_id: flow.clientId,
        device_code: flow.deviceCode,
        ...(flow.clientSecret ? { client_secret: flow.clientSecret } : {}),
      });

      if (response.access_token) {
        this.activeFlows.delete(serverId);
        persistCredentials(flow, response);
        return {
          status: "authenticated",
          serverId,
          message: "Microsoft 365 credentials were stored.",
          reused: false,
        };
      }

      return handleTokenError(flow, response);
    } catch (error) {
      flow.intervalSeconds += SLOW_DOWN_INCREMENT_SECONDS;
      return {
        status: "network_timeout",
        serverId,
        message:
          error instanceof Error && error.message
            ? error.message
            : "Microsoft 365 authentication timed out. Check your connection and try again.",
        retryAfterSeconds: nextRetrySeconds(flow),
        expiresAt: flow.expiresAt,
      };
    }
  }

  static resetForTests(): void {
    this.activeFlows.clear();
  }
}

function handleTokenError(flow: ActiveFlow, response: TokenResponse): Ms365DeviceCodePollResult {
  const code = normalizeErrorCode(response.error);
  if (code === "authorization_pending") {
    return {
      status: "pending",
      serverId: flow.serverId,
      message: "Waiting for Microsoft 365 authorization.",
      retryAfterSeconds: nextRetrySeconds(flow),
      expiresAt: flow.expiresAt,
    };
  }

  if (code === "slow_down") {
    flow.intervalSeconds += SLOW_DOWN_INCREMENT_SECONDS;
    return {
      status: "rate_limited",
      serverId: flow.serverId,
      message: "Microsoft asked CoWork OS to slow down polling.",
      retryAfterSeconds: nextRetrySeconds(flow),
      expiresAt: flow.expiresAt,
    };
  }

  if (code === "authorization_declined" || code === "access_denied") {
    Ms365DeviceCodeAuth.cancel(flow.serverId);
    return {
      status: code,
      serverId: flow.serverId,
      message: "Microsoft 365 authorization was declined. You can try again.",
    };
  }

  if (code === "expired_token" || code === "bad_verification_code") {
    Ms365DeviceCodeAuth.cancel(flow.serverId);
    return {
      status: code,
      serverId: flow.serverId,
      message:
        code === "expired_token"
          ? "The Microsoft 365 device code expired. Start setup again."
          : "Microsoft rejected the device code. Start setup again.",
    };
  }

  return {
    status: "unknown",
    serverId: flow.serverId,
    message: readableProviderError(response),
  };
}

function persistCredentials(flow: ActiveFlow, response: TokenResponse): void {
  const server = MCPSettingsManager.getServer(flow.serverId);
  if (!server) {
    throw new Error("Microsoft 365 connector is no longer installed.");
  }

  MCPSettingsManager.updateServer(flow.serverId, {
    env: {
      ...(server.env || {}),
      MS365_MCP_CLIENT_ID: flow.clientId,
      MS365_MCP_CLIENT_SECRET: flow.clientSecret || "",
      MS365_MCP_TENANT_ID: flow.tenantId,
      MS365_MCP_ACCESS_TOKEN: response.access_token || "",
      MS365_MCP_REFRESH_TOKEN: response.refresh_token || "",
      MS365_MCP_TOKEN_TYPE: response.token_type || "Bearer",
      MS365_MCP_TOKEN_EXPIRES_AT: response.expires_in
        ? String(Date.now() + response.expires_in * 1000)
        : "",
      MS365_MCP_SCOPES: response.scope || flow.scopes.join(" "),
    },
  });
}

async function postForm<T>(url: string, form: Record<string, string>): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form),
      signal: controller.signal,
    });
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Microsoft 365 authentication timed out. Check your connection and try again.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function hasReusableCredentials(env: Record<string, string>): boolean {
  const expiresAt = Number(env.MS365_MCP_TOKEN_EXPIRES_AT || 0);
  return Boolean(
    env.MS365_MCP_REFRESH_TOKEN ||
      (env.MS365_MCP_ACCESS_TOKEN && Number.isFinite(expiresAt) && expiresAt > Date.now() + 60_000),
  );
}

function normalizeScopes(scopes?: string[]): string[] {
  const values = scopes?.map((scope) => scope.trim()).filter(Boolean);
  return values && values.length > 0 ? values : DEFAULT_MS365_DEVICE_CODE_SCOPES;
}

function positiveNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function firstNonEmpty(...values: Array<string | undefined>): string | undefined {
  return values.find((value) => typeof value === "string" && value.trim().length > 0)?.trim();
}

function normalizeErrorCode(error?: string): string {
  return (error || "").trim().toLowerCase();
}

function nextRetrySeconds(flow: ActiveFlow): number {
  const remainingSeconds = Math.max(0, Math.ceil((flow.expiresAt - Date.now()) / 1000));
  return Math.min(flow.intervalSeconds, remainingSeconds);
}

function readableProviderError(response: { error?: string; error_description?: string }): string {
  return response.error_description || response.error || "Microsoft 365 authentication failed.";
}

function deviceCodeUrl(tenantId: string): string {
  return `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/devicecode`;
}

function tokenUrl(tenantId: string): string {
  return `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`;
}
