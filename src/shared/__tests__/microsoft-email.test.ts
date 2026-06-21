import { describe, expect, it } from "vitest";

import {
  MICROSOFT_EMAIL_DEFAULT_TENANT,
  MICROSOFT_EMAIL_GRAPH_READWRITE_SCOPES,
  MICROSOFT_EMAIL_GRAPH_SEND_SCOPES,
  MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES,
  MICROSOFT_EMAIL_SENDING_ENABLED,
  MICROSOFT_EMAIL_WORK_TENANT,
  getMicrosoftEmailRequestScopes,
} from "../microsoft-email";

describe("Microsoft email tenant constants", () => {
  it("keeps personal Outlook accounts on the consumers tenant", () => {
    expect(MICROSOFT_EMAIL_DEFAULT_TENANT).toBe("consumers");
  });

  it("defaults Microsoft 365 work accounts to the organizations tenant", () => {
    expect(MICROSOFT_EMAIL_WORK_TENANT).toBe("organizations");
  });
});

describe("Microsoft email default scopes", () => {
  it("keeps Microsoft Graph email sending disabled by default", () => {
    expect(MICROSOFT_EMAIL_SENDING_ENABLED).toBe(false);
  });

  it("requests read/sync access without Mail.Send", () => {
    expect(MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES).toEqual([
      "https://graph.microsoft.com/Mail.ReadWrite",
      "offline_access",
    ]);
    expect(MICROSOFT_EMAIL_GRAPH_READWRITE_SCOPES).toEqual([
      "https://graph.microsoft.com/Mail.ReadWrite",
      "offline_access",
    ]);
    expect(MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES).not.toContain(
      "https://graph.microsoft.com/Mail.Send",
    );
  });

  it("selects read scopes while the send flag is off", () => {
    expect(getMicrosoftEmailRequestScopes(false)).toEqual([
      "https://graph.microsoft.com/Mail.ReadWrite",
      "offline_access",
    ]);
    expect(getMicrosoftEmailRequestScopes()).not.toContain("https://graph.microsoft.com/Mail.Send");
  });

  it("selects Mail.Send scopes when the send flag is on", () => {
    expect(getMicrosoftEmailRequestScopes(true)).toEqual([...MICROSOFT_EMAIL_GRAPH_SEND_SCOPES]);
    expect(getMicrosoftEmailRequestScopes(true)).toContain("https://graph.microsoft.com/Mail.Send");
  });
});
