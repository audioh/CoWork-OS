export const MICROSOFT_EMAIL_OAUTH_DEFAULT_SCOPES = [
  "https://graph.microsoft.com/Mail.ReadWrite",
  "offline_access",
] as const;

export const MICROSOFT_EMAIL_GRAPH_READWRITE_SCOPES = [
  "https://graph.microsoft.com/Mail.ReadWrite",
  "offline_access",
] as const;

export const MICROSOFT_EMAIL_GRAPH_SEND_SCOPES = [
  "https://graph.microsoft.com/Mail.ReadWrite",
  "https://graph.microsoft.com/Mail.Send",
  "offline_access",
] as const;

export const MICROSOFT_EMAIL_SENDING_ENABLED = false;

/**
 * OAuth authority tenant used for personal Outlook.com/Hotmail/Live/MSN mailboxes.
 * `consumers` restricts sign-in to Microsoft personal accounts.
 */
export const MICROSOFT_EMAIL_DEFAULT_TENANT = "consumers";
/**
 * OAuth authority tenant used for Microsoft 365 work/school (organization) mailboxes.
 * `organizations` allows any Entra ID tenant (single- and multi-tenant orgs) while
 * excluding personal accounts. Use `common` only when a single registration must
 * accept both personal and work accounts.
 */
export const MICROSOFT_EMAIL_WORK_TENANT = "organizations";
export const MICROSOFT_EMAIL_OAUTH_PROVIDER = "microsoft";

export const MICROSOFT_GRAPH_MAIL_READWRITE_SCOPE = "https://graph.microsoft.com/Mail.ReadWrite";
export const MICROSOFT_GRAPH_MAIL_SEND_SCOPE = "https://graph.microsoft.com/Mail.Send";
const OFFLINE_ACCESS_SCOPE = "offline_access";

export function getMicrosoftEmailRequestScopes(
  sendingEnabled = MICROSOFT_EMAIL_SENDING_ENABLED,
): string[] {
  return sendingEnabled
    ? [...MICROSOFT_EMAIL_GRAPH_SEND_SCOPES]
    : [...MICROSOFT_EMAIL_GRAPH_READWRITE_SCOPES];
}

export function normalizeMicrosoftEmailReadScopes(scopes?: readonly string[]): string[] {
  const normalized = new Set((scopes || []).map((scope) => scope.trim().toLowerCase()));
  const readScopes = normalized.has(MICROSOFT_GRAPH_MAIL_READWRITE_SCOPE.toLowerCase())
    ? [MICROSOFT_GRAPH_MAIL_READWRITE_SCOPE]
    : [];
  return readScopes.length > 0
    ? [...readScopes, OFFLINE_ACCESS_SCOPE]
    : [...MICROSOFT_EMAIL_GRAPH_READWRITE_SCOPES];
}

export function normalizeMicrosoftEmailRequestScopes(
  scopes?: readonly string[],
  sendingEnabled = MICROSOFT_EMAIL_SENDING_ENABLED,
): string[] {
  return sendingEnabled
    ? getMicrosoftEmailRequestScopes(true)
    : normalizeMicrosoftEmailReadScopes(scopes);
}
