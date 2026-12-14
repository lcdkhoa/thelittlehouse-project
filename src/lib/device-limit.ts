export type LiveSession = {
  token: string;
  createdAt: Date | string;
  impersonatedBy?: string | null;
};

/** Tokens to delete after `currentToken` was created. Pure; see D-500. */
export function sessionsToEvict(
  sessions: LiveSession[],
  opts: { limit: number; isAdmin: boolean; currentToken: string },
): string[] {
  if (opts.isAdmin) return [];

  const effectiveLimit =
    Number.isFinite(opts.limit) && opts.limit >= 1 ? Math.floor(opts.limit) : 1;

  const real = sessions.filter((s) => !s.impersonatedBy);
  if (real.length <= effectiveLimit) return [];

  const sorted = [...real].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );

  const excess = real.length - effectiveLimit;
  const candidates = sorted
    .filter((s) => s.token !== opts.currentToken)
    .slice(0, excess)
    .map((s) => s.token);

  return [...new Set(candidates)];
}
