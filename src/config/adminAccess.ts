export function getAuthorizedAdminEmails(): string[] {
  const buildDefined =
    typeof __SIPPINSLOW_ADMIN_EMAILS__ !== 'undefined' &&
    __SIPPINSLOW_ADMIN_EMAILS__
      ? __SIPPINSLOW_ADMIN_EMAILS__
      : '';
  const envEmails =
    buildDefined ||
    (import.meta.env.VITE_ADMIN_EMAILS as string | undefined) ||
    '';

  const parsed = envEmails
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  return Array.from(new Set(parsed));
}

export function hasConfiguredAdminAllowlist(): boolean {
  return getAuthorizedAdminEmails().length > 0;
}

export function isAuthorizedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const allowlist = getAuthorizedAdminEmails();
  if (allowlist.length === 0) {
    // When VITE_ADMIN_EMAILS is not configured yet, Google OAuth + Google Drive
    // spreadsheet permissions enforce server-side access control.
    return true;
  }
  const normalized = email.trim().toLowerCase();
  return allowlist.includes(normalized);
}
