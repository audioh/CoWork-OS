import { describe, expect, it } from "vitest";
import {
  MICROSOFT_365_IMAP_UNSUPPORTED_MESSAGE,
  MICROSOFT_CONSUMER_IMAP_UNSUPPORTED_MESSAGE,
  getUnsupportedManualEmailSetupMessage,
  isMicrosoft365WorkEmailHost,
  isMicrosoftConsumerEmailAddress,
} from "../email-provider-support";

describe("email-provider-support", () => {
  it("detects Microsoft consumer mailbox domains", () => {
    expect(isMicrosoftConsumerEmailAddress("user@msn.com")).toBe(true);
    expect(isMicrosoftConsumerEmailAddress("user@outlook.co.uk")).toBe(true);
    expect(isMicrosoftConsumerEmailAddress("user@example.com")).toBe(false);
  });

  it("detects Microsoft 365 work mailbox hosts", () => {
    expect(isMicrosoft365WorkEmailHost("outlook.office365.com")).toBe(true);
    expect(isMicrosoft365WorkEmailHost("SMTP.OFFICE365.COM")).toBe(true);
    expect(isMicrosoft365WorkEmailHost("imap.gmail.com")).toBe(false);
  });

  it("returns the manual-setup warning for Outlook.com-family accounts", () => {
    expect(
      getUnsupportedManualEmailSetupMessage({
        email: "user@hotmail.com",
        imapHost: "imap-mail.outlook.com",
        smtpHost: "smtp-mail.outlook.com",
      }),
    ).toBe(MICROSOFT_CONSUMER_IMAP_UNSUPPORTED_MESSAGE);
  });

  it("returns the manual-setup warning for Microsoft 365 work hosts", () => {
    expect(
      getUnsupportedManualEmailSetupMessage({
        email: "user@company.com",
        imapHost: "outlook.office365.com",
        smtpHost: "smtp.office365.com",
      }),
    ).toBe(MICROSOFT_365_IMAP_UNSUPPORTED_MESSAGE);
  });

  it("returns the manual-setup warning for the Microsoft 365 provider flag", () => {
    expect(
      getUnsupportedManualEmailSetupMessage({
        provider: "microsoft365",
        email: "user@company.com",
      }),
    ).toBe(MICROSOFT_365_IMAP_UNSUPPORTED_MESSAGE);
  });

  it("allows other providers to continue using password-based IMAP/SMTP", () => {
    expect(
      getUnsupportedManualEmailSetupMessage({
        email: "user@gmail.com",
        imapHost: "imap.gmail.com",
        smtpHost: "smtp.gmail.com",
      }),
    ).toBeNull();
  });
});
