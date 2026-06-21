export const MICROSOFT_CONSUMER_IMAP_UNSUPPORTED_MESSAGE =
  "Outlook.com, Hotmail, Live, and MSN accounts require OAuth2/Modern Auth. Use the Outlook.com provider and connect with Microsoft OAuth instead of a password. Before connecting, create a Microsoft Entra app registration for personal Microsoft accounts, add the Mobile and desktop redirect URI http://localhost, and grant delegated Microsoft Graph Mail.ReadWrite permission.";

export const MICROSOFT_365_IMAP_UNSUPPORTED_MESSAGE =
  "Microsoft 365 work accounts require OAuth2/Modern Auth. Use the Microsoft 365 provider and reconnect with Microsoft sign-in instead of an IMAP/SMTP password.";

const MICROSOFT_365_WORK_EMAIL_HOSTS = new Set([
  "outlook.office365.com",
  "smtp.office365.com",
]);

function normalizeEmailDomain(email: string | undefined): string | null {
  if (!email) return null;
  const atIndex = email.lastIndexOf("@");
  if (atIndex === -1) return null;
  const domain = email.slice(atIndex + 1).trim().toLowerCase();
  return domain || null;
}

function normalizeEmailHost(host: string | undefined): string | null {
  const normalized = host?.trim().toLowerCase().replace(/\.$/, "");
  return normalized || null;
}

export function isMicrosoftConsumerEmailDomain(domain: string | null | undefined): boolean {
  if (!domain) return false;
  return (
    domain === "msn.com" ||
    domain === "passport.com" ||
    domain === "outlook.com" ||
    domain === "hotmail.com" ||
    domain === "live.com" ||
    domain.startsWith("outlook.") ||
    domain.startsWith("hotmail.") ||
    domain.startsWith("live.")
  );
}

export function isMicrosoftConsumerEmailAddress(email: string | undefined): boolean {
  return isMicrosoftConsumerEmailDomain(normalizeEmailDomain(email));
}

export function isMicrosoft365WorkEmailHost(host: string | undefined): boolean {
  const normalized = normalizeEmailHost(host);
  return normalized ? MICROSOFT_365_WORK_EMAIL_HOSTS.has(normalized) : false;
}

export function isMicrosoft365WorkManualEmailSetup(config: {
  provider?: string;
  imapHost?: string;
  smtpHost?: string;
}): boolean {
  return (
    config.provider === "microsoft365" ||
    isMicrosoft365WorkEmailHost(config.imapHost) ||
    isMicrosoft365WorkEmailHost(config.smtpHost)
  );
}

export function getUnsupportedManualEmailSetupMessage(config: {
  email?: string;
  provider?: string;
  imapHost?: string;
  smtpHost?: string;
}): string | null {
  if (isMicrosoft365WorkManualEmailSetup(config)) {
    return MICROSOFT_365_IMAP_UNSUPPORTED_MESSAGE;
  }

  if (isMicrosoftConsumerEmailAddress(config.email)) {
    return MICROSOFT_CONSUMER_IMAP_UNSUPPORTED_MESSAGE;
  }

  return null;
}
