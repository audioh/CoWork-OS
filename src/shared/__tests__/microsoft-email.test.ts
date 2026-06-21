import { describe, expect, it } from "vitest";

import {
  MICROSOFT_EMAIL_DEFAULT_TENANT,
  MICROSOFT_EMAIL_GRAPH_READWRITE_SCOPES,
  MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES,
  MICROSOFT_EMAIL_WORK_TENANT,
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
});
