import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetServer, mockUpdateServer } = vi.hoisted(() => ({
  mockGetServer: vi.fn(),
  mockUpdateServer: vi.fn(),
}));

vi.mock("../../settings", () => ({
  MCPSettingsManager: {
    getServer: mockGetServer,
    updateServer: mockUpdateServer,
  },
}));

import { Ms365DeviceCodeAuth } from "../ms365-device-code";

function mockServer(env: Record<string, string> = {}) {
  mockGetServer.mockReturnValue({
    id: "ms-365",
    name: "Microsoft 365",
    enabled: false,
    transport: "stdio",
    env,
  });
}

function mockFetchResponses(...responses: Array<Record<string, unknown> | Error>) {
  globalThis.fetch = vi.fn(async () => {
    const next = responses.shift();
    if (next instanceof Error) {
      throw next;
    }
    return {
      json: async () => next,
    } as Response;
  }) as typeof fetch;
}

describe("Ms365DeviceCodeAuth", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-21T00:00:00.000Z"));
    vi.clearAllMocks();
    Ms365DeviceCodeAuth.resetForTests();
    mockServer({ MS365_MCP_CLIENT_ID: "client-id", MS365_MCP_TENANT_ID: "common" });
  });

  it("returns stored credentials without starting device-code setup", async () => {
    mockServer({
      MS365_MCP_CLIENT_ID: "client-id",
      MS365_MCP_ACCESS_TOKEN: "access",
      MS365_MCP_TOKEN_EXPIRES_AT: String(Date.now() + 120_000),
    });
    globalThis.fetch = vi.fn() as typeof fetch;

    const result = await Ms365DeviceCodeAuth.start({ serverId: "ms-365" });

    expect(result).toMatchObject({ status: "authenticated", reused: true });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("starts device-code setup with provider interval and persists credentials on success", async () => {
    mockFetchResponses(
      {
        device_code: "device-secret",
        user_code: "ABCD-EFGH",
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 600,
        interval: 7,
      },
      {
        access_token: "access-token",
        refresh_token: "refresh-token",
        expires_in: 3600,
        token_type: "Bearer",
        scope: "User.Read offline_access",
      },
    );

    const start = await Ms365DeviceCodeAuth.start({ serverId: "ms-365" });
    const poll = await Ms365DeviceCodeAuth.poll("ms-365");

    expect(start).toMatchObject({
      status: "ready",
      verificationUri: "https://microsoft.com/devicelogin",
      userCode: "ABCD-EFGH",
      interval: 7,
    });
    expect(poll).toMatchObject({ status: "authenticated", reused: false });
    expect(mockUpdateServer).toHaveBeenCalledWith("ms-365", {
      env: expect.objectContaining({
        MS365_MCP_ACCESS_TOKEN: "access-token",
        MS365_MCP_REFRESH_TOKEN: "refresh-token",
        MS365_MCP_CLIENT_ID: "client-id",
        MS365_MCP_TENANT_ID: "common",
        MS365_MCP_SCOPES: "User.Read offline_access",
      }),
    });
  });

  it("continues polling on authorization_pending using default interval", async () => {
    mockFetchResponses(
      {
        device_code: "device-secret",
        user_code: "ABCD-EFGH",
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 600,
      },
      { error: "authorization_pending" },
    );

    await Ms365DeviceCodeAuth.start({ serverId: "ms-365" });
    const poll = await Ms365DeviceCodeAuth.poll("ms-365");

    expect(poll).toMatchObject({
      status: "pending",
      retryAfterSeconds: 5,
    });
  });

  it("handles slow_down by increasing the retry interval by five seconds", async () => {
    mockFetchResponses(
      {
        device_code: "device-secret",
        user_code: "ABCD-EFGH",
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 600,
        interval: 4,
      },
      { error: "slow_down" },
      { error: "authorization_pending" },
    );

    await Ms365DeviceCodeAuth.start({ serverId: "ms-365" });
    const slowed = await Ms365DeviceCodeAuth.poll("ms-365");
    const pending = await Ms365DeviceCodeAuth.poll("ms-365");

    expect(slowed).toMatchObject({ status: "rate_limited", retryAfterSeconds: 9 });
    expect(pending).toMatchObject({ status: "pending", retryAfterSeconds: 9 });
  });

  it("expires the flow when expires_in is exceeded", async () => {
    mockFetchResponses({
      device_code: "device-secret",
      user_code: "ABCD-EFGH",
      verification_uri: "https://microsoft.com/devicelogin",
      expires_in: 1,
      interval: 5,
    });

    await Ms365DeviceCodeAuth.start({ serverId: "ms-365" });
    vi.advanceTimersByTime(1001);
    const poll = await Ms365DeviceCodeAuth.poll("ms-365");

    expect(poll).toMatchObject({ status: "expired_token" });
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it("maps access denied and authorization declined to recoverable states", async () => {
    mockFetchResponses(
      {
        device_code: "device-secret",
        user_code: "ABCD-EFGH",
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 600,
      },
      { error: "access_denied" },
    );
    await Ms365DeviceCodeAuth.start({ serverId: "ms-365" });
    await expect(Ms365DeviceCodeAuth.poll("ms-365")).resolves.toMatchObject({
      status: "access_denied",
    });

    Ms365DeviceCodeAuth.resetForTests();
    mockFetchResponses(
      {
        device_code: "device-secret",
        user_code: "ABCD-EFGH",
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 600,
      },
      { error: "authorization_declined" },
    );
    await Ms365DeviceCodeAuth.start({ serverId: "ms-365" });
    await expect(Ms365DeviceCodeAuth.poll("ms-365")).resolves.toMatchObject({
      status: "authorization_declined",
    });
  });

  it("allows cancellation without leaving the flow pending", async () => {
    mockFetchResponses({
      device_code: "device-secret",
      user_code: "ABCD-EFGH",
      verification_uri: "https://microsoft.com/devicelogin",
      expires_in: 600,
    });

    await Ms365DeviceCodeAuth.start({ serverId: "ms-365" });
    const cancel = Ms365DeviceCodeAuth.cancel("ms-365");
    const poll = await Ms365DeviceCodeAuth.poll("ms-365");

    expect(cancel).toMatchObject({ status: "cancelled" });
    expect(poll).toMatchObject({ status: "expired_token" });
  });

  it("backs off after network timeouts", async () => {
    mockFetchResponses(
      {
        device_code: "device-secret",
        user_code: "ABCD-EFGH",
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 600,
        interval: 5,
      },
      new Error("socket timed out"),
    );

    await Ms365DeviceCodeAuth.start({ serverId: "ms-365" });
    const poll = await Ms365DeviceCodeAuth.poll("ms-365");

    expect(poll).toMatchObject({
      status: "network_timeout",
      retryAfterSeconds: 10,
    });
  });

  it("maps invalid device codes to a recoverable state", async () => {
    mockFetchResponses(
      {
        device_code: "device-secret",
        user_code: "ABCD-EFGH",
        verification_uri: "https://microsoft.com/devicelogin",
        expires_in: 600,
      },
      { error: "bad_verification_code" },
    );

    await Ms365DeviceCodeAuth.start({ serverId: "ms-365" });
    const poll = await Ms365DeviceCodeAuth.poll("ms-365");

    expect(poll).toMatchObject({ status: "bad_verification_code" });
  });
});
