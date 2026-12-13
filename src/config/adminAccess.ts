const DEFAULT_ADMIN_EMAILS = [
  'mfrizkiandi17@gmail.com',
  'rizkaprastiwi.9g@gmail.com',
  'sippinslow.cservice@gmail.com',
];

export function getAuthorizedAdminEmails(): string[] {
  const envEmails = (import.meta.env.VITE_ADMIN_EMAILS as string | undefined) ?? '';
  const parsed = envEmails
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  return Array.from(new Set([...DEFAULT_ADMIN_EMAILS, ...parsed]));
}

export function isAuthorizedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return getAuthorizedAdminEmails().includes(normalized);
}
