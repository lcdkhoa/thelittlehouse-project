export interface RawUserSession {
  id: string;
  userAgent?: string | null;
  createdAt: Date | string;
}

export interface ClientSession {
  id: string;
  userAgent: string | null;
  createdAt: string;
}

/**
 * Strip server-only fields (notably `token`, `ipAddress`, `userId`) before
 * passing Better Auth sessions from the RSC loader to the client panel (#113).
 */
export function toClientSessions(sessions: readonly RawUserSession[]): ClientSession[] {
  return sessions.map((s) => ({
    id: s.id,
    userAgent: s.userAgent ?? null,
    createdAt: new Date(s.createdAt).toISOString(),
  }));
}
