import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { isLegacyMicrosoft365PasswordChannel } from "../EmailSettings";

const emailSettingsPath = fileURLToPath(new URL("../EmailSettings.tsx", import.meta.url));

describe("EmailSettings Microsoft 365 legacy migration", () => {
  it("detects legacy Microsoft 365 password channels", () => {
    expect(
      isLegacyMicrosoft365PasswordChannel({
        id: "email-1",
        type: "email",
        name: "Email",
        enabled: true,
        status: "connected",
        securityMode: "open",
        createdAt: 1,
        config: {
          protocol: "imap-smtp",
          authMethod: "password",
          email: "user@company.com",
          imapHost: "outlook.office365.com",
          smtpHost: "smtp.office365.com",
        },
      }),
    ).toBe(true);
  });

  it("does not flag Microsoft OAuth or non-Microsoft password channels", () => {
    expect(
      isLegacyMicrosoft365PasswordChannel({
        id: "email-1",
        type: "email",
        name: "Email",
        enabled: true,
        status: "connected",
        securityMode: "open",
        createdAt: 1,
        config: {
          protocol: "imap-smtp",
          authMethod: "oauth",
          oauthProvider: "microsoft",
          imapHost: "outlook.office365.com",
        },
      }),
    ).toBe(false);

    expect(
      isLegacyMicrosoft365PasswordChannel({
        id: "email-2",
        type: "email",
        name: "Email",
        enabled: true,
        status: "connected",
        securityMode: "open",
        createdAt: 1,
        config: {
          protocol: "imap-smtp",
          authMethod: "password",
          imapHost: "imap.example.com",
          smtpHost: "smtp.example.com",
        },
      }),
    ).toBe(false);
  });

  it("renders the Microsoft 365 reconnect prompt in the configured-channel view", () => {
    const source = readFileSync(emailSettingsPath, "utf8");

    expect(source).toContain("isLegacyMicrosoft365PasswordConfig &&");
    expect(source).toContain("Reconnect this Microsoft 365 email channel");
    expect(source).toContain("Reconnect with Microsoft 365 sign-in");
    expect(source).toContain("Your existing settings are preserved until OAuth succeeds.");
  });
});