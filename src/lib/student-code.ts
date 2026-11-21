export const STUDENT_CODE_MAX_LEN = 20;
export const PASTE_MAX_LINES = 500;

const CODE_CHARS = /^[\p{L}\p{N}_./-]+$/u;
const NAME_COLLATOR = new Intl.Collator("vi", { sensitivity: "base" });

export function normalizeCode(code: string): string {
  return code.normalize("NFC").trim().toUpperCase();
}

export type CodeFormatError = "empty" | "tooLong" | "badChars";

export function validateCodeFormat(raw: string): CodeFormatError | null {
  const value = raw.normalize("NFC").trim();
  if (value === "") return "empty";
  if (value.length > STUDENT_CODE_MAX_LEN) return "tooLong";
  if (!CODE_CHARS.test(value)) return "badChars";
  return null;
}

export type ParsedPattern = { prefix: string; suffix: string; digits: number };
export type PatternError =
  "patternEmpty" | "patternTooLong" | "patternNoHash" | "patternManyHash" | "patternBadChars";

export function parsePattern(
  raw: string,
): { ok: true; pattern: ParsedPattern } | { ok: false; error: PatternError } {
  const value = raw.normalize("NFC").trim();
  if (value === "") return { ok: false, error: "patternEmpty" };
  if (value.length > STUDENT_CODE_MAX_LEN) return { ok: false, error: "patternTooLong" };
  const runs = value.match(/#+/g);
  if (!runs || runs.length === 0) return { ok: false, error: "patternNoHash" };
  if (runs.length > 1) return { ok: false, error: "patternManyHash" };
  const run = runs[0];
  if (run === undefined) return { ok: false, error: "patternNoHash" };
  const index = value.indexOf(run);
  const prefix = value.slice(0, index);
  const suffix = value.slice(index + run.length);
  const fixed = prefix + suffix;
  if (fixed !== "" && !CODE_CHARS.test(fixed)) return { ok: false, error: "patternBadChars" };
  return { ok: true, pattern: { prefix, suffix, digits: run.length } };
}

export type CodeMember = {
  userId: string;
  name: string;
  email: string;
  code: string | null;
  firstJoinedAt: string;
};

export type CodeContext = { members: CodeMember[]; reservedCodes: string[] };
export type MemberOrder = "name" | "joined";

function displayNameOf(member: CodeMember): string {
  return member.name.trim() || member.email;
}

function givenNameKey(displayName: string): string {
  const parts = displayName.trim().split(/\s+/);
  return parts[parts.length - 1] ?? "";
}

function compareMembersByName(a: CodeMember, b: CodeMember): number {
  const aDisplay = displayNameOf(a);
  const bDisplay = displayNameOf(b);
  const byGivenName = NAME_COLLATOR.compare(givenNameKey(aDisplay), givenNameKey(bDisplay));
  if (byGivenName !== 0) return byGivenName;
  const byDisplayName = NAME_COLLATOR.compare(aDisplay, bDisplay);
  if (byDisplayName !== 0) return byDisplayName;
  return a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;
}

export function sortMembers(members: CodeMember[], order: MemberOrder): CodeMember[] {
  return members.slice().sort((a, b) => {
    if (order === "joined") {
      if (a.firstJoinedAt < b.firstJoinedAt) return -1;
      if (a.firstJoinedAt > b.firstJoinedAt) return 1;
    }
    return compareMembersByName(a, b);
  });
}

export type AutoInput = {
  pattern: string;
  start: number;
  order: MemberOrder;
  scope: "blank" | "all";
};

export type AutoRow = {
  userId: string;
  name: string;
  oldCode: string | null;
  newCode: string;
};

export type AutoPlan =
  | { ok: true; rows: AutoRow[]; skippedReserved: string[] }
  | { ok: false; error: PatternError | "startInvalid" | "overflow"; max?: number };

export function planAuto(ctx: CodeContext, input: AutoInput): AutoPlan {
  const parsed = parsePattern(input.pattern);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  if (!Number.isFinite(input.start) || !Number.isInteger(input.start) || input.start < 0) {
    return { ok: false, error: "startInvalid" };
  }
  const { prefix, suffix, digits } = parsed.pattern;
  const max = 10 ** digits - 1;
  const sorted = sortMembers(ctx.members, input.order);
  const targets =
    input.scope === "blank"
      ? sorted.filter((member) => member.code === null || member.code.trim() === "")
      : sorted;
  const reserved = new Set(ctx.reservedCodes.map((code) => normalizeCode(code)));
  const used = new Set(reserved);
  if (input.scope === "blank") {
    for (const member of ctx.members) {
      if (member.code !== null && member.code.trim() !== "") {
        used.add(normalizeCode(member.code));
      }
    }
  }

  const rows: AutoRow[] = [];
  const skippedReserved: string[] = [];
  let next = input.start;
  for (const member of targets) {
    let newCode = "";
    for (;;) {
      if (next > max) return { ok: false, error: "overflow", max };
      const candidate = `${prefix}${String(next).padStart(digits, "0")}${suffix}`;
      next += 1;
      const normalized = normalizeCode(candidate);
      if (!used.has(normalized)) {
        newCode = candidate;
        break;
      }
      if (reserved.has(normalized) && !skippedReserved.includes(normalized)) {
        skippedReserved.push(normalized);
      }
    }
    used.add(normalizeCode(newCode));
    rows.push({
      userId: member.userId,
      name: displayNameOf(member),
      oldCode: member.code ?? null,
      newCode,
    });
  }
  return { ok: true, rows, skippedReserved };
}

export type PasteStatus =
  | "new"
  | "change"
  | "same"
  | "notInClass"
  | "badFormat"
  | "badCode"
  | "duplicateStudent"
  | "duplicateCode"
  | "reserved"
  | "takenByOther";

export type PasteRow = {
  line: number;
  email: string;
  code: string;
  status: PasteStatus;
  userId?: string;
  oldCode?: string | null;
  refLine?: number;
  ownerName?: string;
};

type PasteCandidate = {
  row: PasteRow;
  member: CodeMember;
  codeNorm: string;
  currentNorm: string | null;
};

export function planPaste(
  ctx: CodeContext,
  text: string,
): { ok: true; rows: PasteRow[] } | { ok: false; error: "tooManyLines" } {
  const withoutBom = text.startsWith("\uFEFF") ? text.slice(1) : text;
  const numbered = withoutBom
    .split(/\r?\n/)
    .map((raw, index) => ({ line: index + 1, raw }))
    .filter((item) => item.raw.trim() !== "");
  if (numbered.length > PASTE_MAX_LINES) return { ok: false, error: "tooManyLines" };

  const reserved = new Set(ctx.reservedCodes.map((code) => normalizeCode(code)));
  const entries: Array<{ row: PasteRow; candidate: PasteCandidate | null }> = [];
  const seenUsers = new Map<string, number>();
  const seenCodes = new Map<string, number>();

  for (const { line, raw } of numbered) {
    const parts = raw
      .split(/\s*[,;\t]\s*/)
      .map((part) => part.trim())
      .filter(Boolean);
    const email = (parts[0] ?? "").normalize("NFC");
    const code = (parts[1] ?? "").normalize("NFC");
    const row: PasteRow = { line, email, code, status: "new" };

    if (parts.length !== 2 || !email.includes("@")) {
      row.status = "badFormat";
      entries.push({ row, candidate: null });
      continue;
    }

    const member = ctx.members.find((item) => item.email.toLowerCase() === email.toLowerCase());
    if (!member) {
      row.status = "notInClass";
      entries.push({ row, candidate: null });
      continue;
    }

    const priorStudentLine = seenUsers.get(member.userId);
    if (priorStudentLine !== undefined) {
      row.status = "duplicateStudent";
      row.refLine = priorStudentLine;
      entries.push({ row, candidate: null });
      continue;
    }
    seenUsers.set(member.userId, line);

    if (validateCodeFormat(code) !== null) {
      row.status = "badCode";
      entries.push({ row, candidate: null });
      continue;
    }

    const codeNorm = normalizeCode(code);
    const priorCodeLine = seenCodes.get(codeNorm);
    if (priorCodeLine !== undefined) {
      row.status = "duplicateCode";
      row.refLine = priorCodeLine;
      entries.push({ row, candidate: null });
      continue;
    }
    seenCodes.set(codeNorm, line);

    if (reserved.has(codeNorm)) {
      row.status = "reserved";
      entries.push({ row, candidate: null });
      continue;
    }

    row.userId = member.userId;
    row.oldCode = member.code ?? null;
    entries.push({
      row,
      candidate: {
        row,
        member,
        codeNorm,
        currentNorm:
          member.code !== null && member.code.trim() !== "" ? normalizeCode(member.code) : null,
      },
    });
  }

  let candidates = entries
    .map((entry) => entry.candidate)
    .filter((candidate): candidate is PasteCandidate => candidate !== null);

  let changed = true;
  while (changed) {
    changed = false;
    const final = new Map<string, string>();
    for (const member of ctx.members) {
      if (member.code !== null && member.code.trim() !== "") {
        final.set(member.userId, normalizeCode(member.code));
      }
    }
    for (const candidate of candidates) {
      final.set(candidate.member.userId, candidate.codeNorm);
    }

    const holders = new Map<string, string[]>();
    for (const [userId, normalized] of final) {
      const list = holders.get(normalized);
      if (list) list.push(userId);
      else holders.set(normalized, [userId]);
    }

    const conflicts = new Set<string>();
    for (const [normalized, userIds] of holders) {
      if (userIds.length > 1) conflicts.add(normalized);
    }
    if (conflicts.size === 0) break;

    const removed = new Set<PasteCandidate>();
    for (const candidate of candidates) {
      if (!conflicts.has(candidate.codeNorm)) continue;
      if (candidate.currentNorm === candidate.codeNorm) continue;

      let ownerName: string | undefined;
      for (const member of ctx.members) {
        if (member.userId === candidate.member.userId) continue;
        if (member.code === null || member.code.trim() === "") continue;
        if (normalizeCode(member.code) !== candidate.codeNorm) continue;
        ownerName = displayNameOf(member);
        break;
      }
      if (ownerName === undefined) {
        for (const other of candidates) {
          if (other === candidate) continue;
          if (other.codeNorm !== candidate.codeNorm) continue;
          ownerName = displayNameOf(other.member);
          break;
        }
      }

      candidate.row.status = "takenByOther";
      if (ownerName !== undefined) candidate.row.ownerName = ownerName;
      removed.add(candidate);
    }
    if (removed.size === 0) break;
    candidates = candidates.filter((candidate) => !removed.has(candidate));
    changed = true;
  }

  for (const candidate of candidates) {
    if (candidate.currentNorm === candidate.codeNorm) {
      candidate.row.status = "same";
    } else if (candidate.member.code !== null && candidate.member.code.trim() !== "") {
      candidate.row.status = "change";
    } else {
      candidate.row.status = "new";
    }
  }

  return { ok: true, rows: entries.map((entry) => entry.row) };
}

export type Assignment = { userId: string; code: string | null; expected: string | null };
export type BatchConflict = {
  userId: string;
  code?: string;
  /**
   * Mã em đang giữ trên server ngay lúc kiểm. Chỉ có ở `reason: "stale"`;
   * `null` nghĩa là em chưa có mã. Không dùng `code` (đó là mã định ghi).
   */
  current?: string | null;
  reason: "notMember" | "badCode" | "duplicateStudent" | "taken" | "reserved" | "stale";
  takenBy?: string;
};

type AppliedAssignment = { userId: string; code: string | null; codeNorm: string | null };

export function checkBatch(ctx: CodeContext, assignments: Assignment[]): BatchConflict[] {
  const conflicts: BatchConflict[] = [];
  const membersById = new Map(ctx.members.map((member) => [member.userId, member]));
  const reserved = new Set(ctx.reservedCodes.map((code) => normalizeCode(code)));
  const seenUsers = new Set<string>();
  const applied: AppliedAssignment[] = [];

  for (const assignment of assignments) {
    const member = membersById.get(assignment.userId);
    if (!member) {
      conflicts.push({ userId: assignment.userId, reason: "notMember" });
      continue;
    }
    if (normalizeCode(member.code ?? "") !== normalizeCode(assignment.expected ?? "")) {
      conflicts.push({ userId: assignment.userId, reason: "stale", current: member.code ?? null });
      continue;
    }
    if (seenUsers.has(assignment.userId)) {
      conflicts.push({ userId: assignment.userId, reason: "duplicateStudent" });
      continue;
    }
    seenUsers.add(assignment.userId);
    if (assignment.code === null) {
      applied.push({ userId: assignment.userId, code: null, codeNorm: null });
      continue;
    }
    if (validateCodeFormat(assignment.code) !== null) {
      conflicts.push({ userId: assignment.userId, reason: "badCode" });
      continue;
    }
    const codeNorm = normalizeCode(assignment.code);
    if (reserved.has(codeNorm)) {
      conflicts.push({ userId: assignment.userId, reason: "reserved" });
      continue;
    }
    applied.push({ userId: assignment.userId, code: assignment.code, codeNorm });
  }

  const final = new Map<string, string>();
  for (const member of ctx.members) {
    if (member.code !== null && member.code.trim() !== "") {
      final.set(member.userId, normalizeCode(member.code));
    }
  }
  for (const assignment of applied) {
    if (assignment.codeNorm === null) final.delete(assignment.userId);
    else final.set(assignment.userId, assignment.codeNorm);
  }

  const holders = new Map<string, string[]>();
  for (const [userId, normalized] of final) {
    const list = holders.get(normalized);
    if (list) list.push(userId);
    else holders.set(normalized, [userId]);
  }

  for (const assignment of applied) {
    if (assignment.codeNorm === null) continue;
    const userIds = holders.get(assignment.codeNorm);
    if (!userIds || userIds.length < 2) continue;
    const otherId = userIds.find((userId) => userId !== assignment.userId);
    if (otherId === undefined) continue;
    const other = membersById.get(otherId);
    if (!other) continue;
    conflicts.push({
      userId: assignment.userId,
      code: assignment.code ?? undefined,
      reason: "taken",
      takenBy: displayNameOf(other),
    });
  }

  return conflicts;
}
