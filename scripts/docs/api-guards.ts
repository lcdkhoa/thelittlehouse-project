import type { GuardEntry, RouteAnnotation, RouteHandler } from "./types";

export const GUARD_CATALOG: readonly GuardEntry[] = [
  // Gates
  {
    name: "requireAuth",
    module: "@/lib/auth",
    kind: "gate",
    enforcesAuth: true,
    async: true,
    returns: "throws",
    meaning: "Requires an authenticated user session (401 if unauthenticated).",
  },
  {
    name: "requireAdmin",
    module: "@/lib/auth",
    kind: "gate",
    enforcesAuth: true,
    async: true,
    returns: "throws",
    meaning: "Requires an authenticated admin session (401/403).",
  },
  {
    name: "requirePermission",
    module: "@/lib/auth",
    kind: "gate",
    enforcesAuth: "unless-read",
    async: true,
    returns: "throws",
    meaning:
      "Checks role capability and ownership for writes; 'read' action is public and does not require a session.",
  },
  {
    name: "isCronAuthorized",
    module: "@/lib/cron/cron-auth",
    kind: "gate",
    enforcesAuth: true,
    async: false,
    returns: "boolean",
    meaning: "Verifies Authorization: Bearer CRON_SECRET header with timing-safe comparison.",
  },
  {
    name: "handleUnlock",
    module: "@/lib/access-unlock",
    kind: "gate",
    enforcesAuth: true,
    async: true,
    returns: "throws",
    meaning:
      "Password-unlock handler that enforces session auth, learner role (unless simulating), rate limit, and course view access.",
  },
  {
    name: "requireCertOwner",
    module: "@/lib/cert-config",
    kind: "gate",
    enforcesAuth: true,
    async: true,
    returns: "throws",
    meaning:
      "Requires authenticated course owner or admin plus the COURSE_CERTIFICATE entitlement.",
  },
  {
    name: "requireCourseBackupAccess",
    module: "@/lib/course-backup-access",
    kind: "gate",
    enforcesAuth: true,
    async: true,
    returns: "throws",
    meaning:
      "Requires authenticated course owner or admin plus the COURSE_BACKUP_RESTORE entitlement.",
  },
  {
    name: "requireProctorOwner",
    module: "@/lib/proctor-config",
    kind: "gate",
    enforcesAuth: true,
    async: true,
    returns: "throws",
    meaning:
      "Requires authenticated course owner or admin, and optionally checks QUIZ_PROCTORING entitlement.",
  },
  {
    name: "withFeature",
    module: "@/lib/with-feature",
    kind: "gate",
    enforcesAuth: false,
    async: false,
    returns: "throws",
    meaning:
      "Higher-order handler wrapper that enforces a boolean feature gate via requireFeature (does not enforce session auth).",
  },
  {
    name: "requireFeature",
    module: "@/lib/entitlements",
    kind: "gate",
    enforcesAuth: false,
    async: true,
    returns: "throws",
    meaning:
      "Enforces a boolean entitlement on the caller's effective tier (does not enforce session auth).",
  },
  {
    name: "requireFeatureForTier",
    module: "@/lib/entitlements",
    kind: "gate",
    enforcesAuth: false,
    async: true,
    returns: "throws",
    meaning:
      "Enforces a boolean entitlement on an explicit tier (e.g. course owner's tier); does not enforce session auth.",
  },

  // Checks
  {
    name: "assertLearner",
    module: "@/lib/auth",
    kind: "check",
    async: false,
    returns: "throws",
    meaning: "Blocks teacher role from learner-only writes (admin is exempt).",
  },
  {
    name: "isCourseTeacher",
    module: "@/lib/auth",
    kind: "check",
    async: true,
    returns: "boolean",
    meaning: "Checks whether a user is the course owner or an accepted co-teacher.",
  },
  {
    name: "getAuthContext",
    module: "@/lib/auth",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Reads the current session user if present (returns null user when unauthenticated).",
  },
  {
    name: "getCurrentUser",
    module: "@/lib/auth",
    kind: "check",
    async: true,
    returns: "throws",
    meaning:
      "Reads the current session user from request headers (returns null when unauthenticated).",
  },
  {
    name: "getLessonGate",
    module: "@/lib/course-access",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Evaluates course view access and module/section/lesson lock status for a viewer.",
  },
  {
    name: "getCourseOwner",
    module: "@/lib/course-access",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Loads the course owner ID and effective tier for a course.",
  },
  {
    name: "getCourseViewAccess",
    module: "@/lib/course-access",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Determines whether a viewer can see a course, its content, and its draft state.",
  },
  {
    name: "getLessonContext",
    module: "@/lib/course-access",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Loads lesson hierarchy context (module, course) for access checks.",
  },
  {
    name: "getModuleContext",
    module: "@/lib/course-access",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Loads module and parent course context for access checks.",
  },
  {
    name: "getSectionContext",
    module: "@/lib/course-access",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Loads section, module, and parent course context for access checks.",
  },
  {
    name: "requireWithin",
    module: "@/lib/entitlements",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Enforces a numeric quota limit on the caller's effective tier.",
  },
  {
    name: "requireWithinForTier",
    module: "@/lib/entitlements",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Enforces a numeric quota limit on an explicit tier (e.g. course owner's tier).",
  },
  {
    name: "getLimit",
    module: "@/lib/entitlements",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Reads a numeric quota limit for the caller's effective tier.",
  },
  {
    name: "getLimitForTier",
    module: "@/lib/entitlements",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Reads a numeric quota limit for an explicit tier.",
  },
  {
    name: "enforceRateLimit",
    module: "@/lib/rate-limit",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Applies rate limiting for the caller key (throws 429 when exceeded).",
  },
  {
    name: "claimIdempotencyKey",
    module: "@/lib/rate-limit",
    kind: "check",
    async: true,
    returns: "boolean",
    meaning: "Claims an idempotency key to prevent duplicate processing.",
  },
  {
    name: "resolveClassCourse",
    module: "@/lib/class-route-guard",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Resolves courseId from classId (404 if missing) for IDOR-safe ownership checks.",
  },
  {
    name: "withCronRun",
    module: "@/lib/cron/with-cron-run",
    kind: "check",
    async: true,
    returns: "throws",
    meaning: "Records CronRun execution telemetry in DB around the handler (no auth check).",
  },
];

export const ROUTE_ANNOTATIONS: readonly RouteAnnotation[] = [
  {
    path: "/api/health",
    method: "GET",
    kind: "public",
    reason: "Liveness probe for Docker and deploy; returns static status, no data.",
  },
  {
    path: "/api/csp-report",
    method: "POST",
    kind: "public",
    reason: "Browser CSP violation report collector; rate-limited; returns 204.",
  },
  {
    path: "/api/device-link",
    method: "POST",
    kind: "public",
    reason: "Creates a QR sign-in request before the device has a session; IP rate limit 20/60 s.",
  },
  {
    path: "/api/device-link/{requestId}",
    method: "GET",
    kind: "public",
    reason:
      "QR sign-in status poll by unguessable requestId; returns status, user agent and IP of the requesting device.",
  },
  {
    path: "/api/account/verify-email",
    method: "POST",
    kind: "alternative",
    reason:
      "Email-verification token from the link plus the account password; rate-limited per IP and per email.",
  },
  {
    path: "/api/payments/vietqr/webhook",
    method: "POST",
    kind: "alternative",
    reason: "HMAC-SHA256 X-LH-Signature over timestamp and raw body; rate-limited.",
  },
  {
    path: "/api/payments/{provider}/ipn",
    method: "GET",
    kind: "alternative",
    reason: "Payment gateway IPN; provider signature checked by verifyIpn.",
  },
  {
    path: "/api/payments/{provider}/ipn",
    method: "POST",
    kind: "alternative",
    reason: "Payment gateway IPN; provider signature checked by verifyIpn.",
  },
  {
    path: "/api/courses",
    method: "GET",
    kind: "public",
    reason: "Public catalog list; rows filtered by courseListWhere(viewer).",
  },
  {
    path: "/api/courses/{id}",
    method: "GET",
    kind: "public",
    reason: "Course overview; 404 unless getCourseViewAccess(...).canView.",
  },
];

export function validateAnnotations(
  annotations: readonly RouteAnnotation[],
  handlers: readonly RouteHandler[],
): string[] {
  const keys = new Set(handlers.map((h) => `${h.method} ${h.path}`));
  const errors: string[] = [];
  for (const ann of annotations) {
    const k = `${ann.method} ${ann.path}`;
    if (!keys.has(k)) {
      errors.push(`Annotation targets non-existent handler: ${k}`);
    }
  }
  return errors;
}
