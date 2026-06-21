import { afterEach, describe, expect, it, vi } from "vitest";

import {
  MICROSOFT_EMAIL_GRAPH_SEND_SCOPES,
  MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES,
  getMicrosoftEmailRequestScopes,
  normalizeMicrosoftEmailRequestScopes,
  normalizeMicrosoftEmailReadScopes,
} from "../../../shared/microsoft-email";
import {
  buildMicrosoftEmailAuthorizeUrl,
  mapMicrosoftAuthError,
  startMicrosoftEmailDeviceCodeOAuth,
} from "../microsoft-email-oauth";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("buildMicrosoftEmailAuthorizeUrl", () => {
  it("uses a single supported prompt value for Microsoft auth", () => {
    const authUrl = buildMicrosoftEmailAuthorizeUrl({
      tenant: "consumers",
      clientId: "client-id",
      redirectUri: "http://localhost:18767",
      scopes: MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES,
      state: "state-123",
      codeChallenge: "challenge-123",
      loginHint: "person@example.com",
    });

    expect(authUrl.origin).toBe("https://login.microsoftonline.com");
    expect(authUrl.pathname).toBe("/consumers/oauth2/v2.0/authorize");
    expect(authUrl.searchParams.get("prompt")).toBe("select_account");
    expect(authUrl.searchParams.get("scope")).toBe(MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES.join(" "));
    expect(authUrl.searchParams.get("scope")).not.toContain("Mail.Send");
    expect(authUrl.searchParams.get("login_hint")).toBe("person@example.com");
  });

  it("respects custom scopes without adding unsupported prompt combinations", () => {
    const authUrl = buildMicrosoftEmailAuthorizeUrl({
      tenant: "common",
      clientId: "client-id",
      redirectUri: "http://localhost:18767",
      scopes: ["offline_access", "https://outlook.office.com/IMAP.AccessAsUser.All"],
      state: "state-123",
      codeChallenge: "challenge-123",
    });

    expect(authUrl.searchParams.get("scope")).toBe(
      "offline_access https://outlook.office.com/IMAP.AccessAsUser.All",
    );
    expect(authUrl.searchParams.get("prompt")).toBe("select_account");
    expect(authUrl.searchParams.get("login_hint")).toBeNull();
  });

  it("can force consent when reauthenticating Microsoft email", () => {
    const authUrl = buildMicrosoftEmailAuthorizeUrl({
      tenant: "consumers",
      clientId: "client-id",
      redirectUri: "http://localhost:18767",
      scopes: MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES,
      state: "state-123",
      codeChallenge: "challenge-123",
      prompt: "consent",
    });

    expect(authUrl.searchParams.get("prompt")).toBe("consent");
  });

  it("uses the shared selector output for Mail.Send authorization when enabled", () => {
    const authUrl = buildMicrosoftEmailAuthorizeUrl({
      tenant: "consumers",
      clientId: "client-id",
      redirectUri: "http://localhost:18767",
      scopes: getMicrosoftEmailRequestScopes(true),
      state: "state-123",
      codeChallenge: "challenge-123",
    });

    expect(authUrl.searchParams.get("scope")).toBe(MICROSOFT_EMAIL_GRAPH_SEND_SCOPES.join(" "));
    expect(authUrl.searchParams.get("scope")).toContain("https://graph.microsoft.com/Mail.Send");
  });
});

describe("mapMicrosoftAuthError", () => {
  it("maps AADSTS65001 (consent required) to friendly message", () => {
    const msg = mapMicrosoftAuthError(
      "AADSTS65001: The user or administrator has not consented to use the application",
    );
    expect(msg).toContain("consent");
    expect(msg).toContain("reconnect");
    expect(msg).not.toContain("AADSTS65001");
  });

  it("maps consent_required error to friendly message", () => {
    const msg = mapMicrosoftAuthError("consent_required");
    expect(msg).toContain("consent");
  });

  it("maps admin_consent_required error to friendly message", () => {
    const msg = mapMicrosoftAuthError("admin_consent_required");
    expect(msg).toContain("consent");
  });

  it("maps AADSTS50020 (wrong tenant) to friendly message", () => {
    const msg = mapMicrosoftAuthError(
      "AADSTS50020: User account from identity provider does not exist in tenant",
    );
    expect(msg).toContain("tenant");
    expect(msg).toContain("reconnect");
    expect(msg).not.toContain("AADSTS50020");
  });

  it("maps AADSTS90072 (wrong tenant) to friendly message", () => {
    const msg = mapMicrosoftAuthError(
      "AADSTS90072: User account is from an external tenant",
    );
    expect(msg).toContain("tenant");
    expect(msg).not.toContain("AADSTS90072");
  });

  it("maps invalid_grant (expired refresh token) to friendly message", () => {
    const msg = mapMicrosoftAuthError(
      "invalid_grant: AADSTS70008 - Refresh token has expired",
    );
    expect(msg).toContain("expired");
    expect(msg).toContain("reconnect");
    expect(msg).not.toContain("invalid_grant");
  });

  it("maps Graph 401 to token-expired message", () => {
    const msg = mapMicrosoftAuthError("Unauthorized", 401);
    expect(msg).toContain("expired");
    expect(msg).toContain("reconnect");
  });

  it("maps Graph 403 (missing Mail.ReadWrite) to permission message", () => {
    const msg = mapMicrosoftAuthError("Access is denied. Check credentials and try again.", 403);
    expect(msg).toContain("Mail.ReadWrite");
    expect(msg).toContain("reconnect");
  });

  it("maps Graph 403 with Mail.Send reference to send-permission message", () => {
    const msg = mapMicrosoftAuthError(
      "Insufficient privileges to complete the operation (Mail.Send)",
      403,
    );
    expect(msg).toContain("Mail.Send");
    expect(msg).toContain("reconnect");
  });

  it("does not leak raw token values embedded in error descriptions", () => {
    const rawWithToken =
      "AADSTS65001: Token=eyJhbGciOiJSUzI1NiJ9.secret-payload.sig – consent required";
    const msg = mapMicrosoftAuthError(rawWithToken);
    // The mapped message must not include the raw AADSTS code or embedded token data
    expect(msg).not.toContain("AADSTS65001");
    expect(msg).not.toContain("eyJhbGciOiJSUzI1NiJ9");
    expect(msg).toContain("consent");
  });

  it("returns raw message unchanged when no known pattern matches", () => {
    const raw = "Some unexpected network error";
    expect(mapMicrosoftAuthError(raw)).toBe(raw);
  });
});

describe("normalizeMicrosoftEmailReadScopes", () => {
  it("drops legacy Mail.Send from read/sync scope requests", () => {
    expect(
      normalizeMicrosoftEmailReadScopes([
        "https://graph.microsoft.com/Mail.ReadWrite",
        "https://graph.microsoft.com/Mail.Send",
        "Mail.Send",
        "https://outlook.office.com/IMAP.AccessAsUser.All",
        "offline_access",
      ]),
    ).toEqual(MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES);
  });

  it("falls back to Graph read scopes when only legacy Outlook scopes are stored", () => {
    expect(
      normalizeMicrosoftEmailReadScopes([
        "https://outlook.office.com/IMAP.AccessAsUser.All",
        "https://outlook.office.com/SMTP.Send",
        "offline_access",
      ]),
    ).toEqual(MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES);
  });
});

describe("normalizeMicrosoftEmailRequestScopes", () => {
  it("strips Mail.Send from OAuth requests while the flag is off", () => {
    expect(
      normalizeMicrosoftEmailRequestScopes([
        "https://graph.microsoft.com/Mail.ReadWrite",
        "https://graph.microsoft.com/Mail.Send",
        "offline_access",
      ]),
    ).toEqual(MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES);
  });

  it("returns send scopes when the flag is on", () => {
    expect(normalizeMicrosoftEmailRequestScopes(MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES, true)).toEqual(
      MICROSOFT_EMAIL_GRAPH_SEND_SCOPES,
    );
  });
});

describe("startMicrosoftEmailDeviceCodeOAuth", () => {
  it("requests a device code, emits the prompt, and polls until success", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        text: async () => JSON.stringify({
          device_code: "device-code",
          user_code: "ABCD-EFGH",
          verification_uri: "https://microsoft.com/devicelogin",
          message: "Use ABCD-EFGH",
          expires_in: 900,
          interval: 1,
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        statusText: "Bad Request",
        text: async () => JSON.stringify({ error: "authorization_pending" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: async () => JSON.stringify({
          access_token: "access-token",
          refresh_token: "refresh-token",
          expires_in: 3600,
          token_type: "Bearer",
          scope: MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES.join(" "),
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const onPrompt = vi.fn();
    const resultPromise = startMicrosoftEmailDeviceCodeOAuth(
      { clientId: "client-id", tenant: "organizations" },
      onPrompt,
    );

    await vi.waitFor(() => expect(onPrompt).toHaveBeenCalledOnce());
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(1000);
    const result = await resultPromise;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [deviceUrl, deviceRequest] = fetchMock.mock.calls[0];
    expect(deviceUrl).toBe("https://login.microsoftonline.com/organizations/oauth2/v2.0/devicecode");
    const deviceBody = new URLSearchParams(deviceRequest.body);
    expect(deviceBody.get("client_id")).toBe("client-id");
    expect(deviceBody.get("scope")).toBe(MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES.join(" "));
    expect(onPrompt).toHaveBeenCalledWith({
      userCode: "ABCD-EFGH",
      verificationUri: "https://microsoft.com/devicelogin",
      message: "Use ABCD-EFGH",
      expiresIn: 900,
    });
    expect(result).toMatchObject({
      accessToken: "access-token",
      refreshToken: "refresh-token",
      expiresIn: 3600,
      tokenType: "Bearer",
      scopes: MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES,
    });
  });

  it("backs off when Microsoft returns slow_down", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        text: async () => JSON.stringify({
          device_code: "device-code",
          user_code: "ABCD-EFGH",
          verification_uri: "https://microsoft.com/devicelogin",
          expires_in: 900,
          interval: 1,
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        statusText: "Bad Request",
        text: async () => JSON.stringify({ error: "slow_down" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: async () => JSON.stringify({ access_token: "access-token" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const resultPromise = startMicrosoftEmailDeviceCodeOAuth(
      { clientId: "client-id" },
      vi.fn(),
    );

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(1000);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);

    await expect(resultPromise).resolves.toMatchObject({ accessToken: "access-token" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("fails with a mapped message when the device code expires", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        text: async () => JSON.stringify({
          device_code: "device-code",
          user_code: "ABCD-EFGH",
          verification_uri: "https://microsoft.com/devicelogin",
          expires_in: 900,
          interval: 1,
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        statusText: "Bad Request",
        text: async () => JSON.stringify({ error: "expired_token" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const resultPromise = startMicrosoftEmailDeviceCodeOAuth(
      { clientId: "client-id" },
      vi.fn(),
    );
    const rejection = expect(resultPromise).rejects.toThrow("Device code expired");

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(1000);
    await rejection;
  });
});
