/**
 * A domain rule violation whose `code` is a stable string the client maps to a
 * localized message (e.g. DOWNGRADE_NOT_LOWER). Replaces throwing bare Errors
 * and dispatching on `.message` at the call site. `handleApiError` turns it into
 * `jsonError(status, code)` and, when `field` is set, attaches it for tier-1
 * form-error routing (D-317).
 *
 * Lives in its own module — with zero imports — so pure libraries can throw it
 * without pulling in `api-helpers`' auth/Prisma import chain (which needs a
 * DATABASE_URL at import time). `api-helpers` re-exports it, so
 * `import { DomainError } from "@/lib/api-helpers"` keeps working.
 */
export class DomainError extends Error {
  status: number;
  /** Optional form field name for tier-1 routing. Third ctor arg is optional so
   * existing `new DomainError(code, status?)` call sites stay valid. */
  field?: string;
  constructor(code: string, status = 400, field?: string) {
    super(code);
    this.name = "DomainError";
    this.status = status;
    if (field) this.field = field;
  }
}
