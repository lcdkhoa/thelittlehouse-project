import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export interface SpecIssue {
  file: string;
  message: string;
}

export interface CheckContext {
  repoRoot: string;
  decisionIds: ReadonlySet<string>;
  endpoints: ReadonlySet<string>;
  schemaModels: ReadonlySet<string>;
  hasTopLevelSymbol(filePath: string, symbol: string): boolean;
  countMatchingTests(filePath: string, segments: string[]): number;
  fileExists(filePath: string): boolean;
}

const REQUIRED_SECTIONS = [
  "## Summary",
  "## Roles",
  "## Rules",
  "## Scenarios",
  "## Endpoints",
  "## UI surfaces",
  "## Data",
  "## Open questions",
] as const;

const REQUIRED_ROLES = ["student", "teacher-owner", "co-teacher", "admin"] as const;
const VALID_ROLES = new Set<string>([...REQUIRED_ROLES, "teacher", "anonymous"]);

function getTestCallKind(expr: ts.Expression): "describe" | "test" | null {
  if (ts.isIdentifier(expr)) {
    if (expr.text === "describe") return "describe";
    if (expr.text === "it" || expr.text === "test") return "test";
    return null;
  }
  if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.expression)) {
    if (expr.expression.text === "describe") return "describe";
    if (expr.expression.text === "it" || expr.expression.text === "test") return "test";
    return null;
  }
  if (ts.isCallExpression(expr)) {
    return getTestCallKind(expr.expression);
  }
  return null;
}

function isSkippedOrTodo(expr: ts.Expression): boolean {
  if (ts.isPropertyAccessExpression(expr)) {
    if (expr.name.text === "skip" || expr.name.text === "todo") return true;
    return isSkippedOrTodo(expr.expression);
  }
  if (ts.isCallExpression(expr)) {
    return isSkippedOrTodo(expr.expression);
  }
  return false;
}

function resolveInsideRepo(
  repoRoot: string,
  relPath: string,
  dirCache: Map<string, Set<string>>,
): string | null {
  if (
    !relPath ||
    path.isAbsolute(relPath) ||
    relPath.startsWith("/") ||
    relPath.startsWith("\\") ||
    relPath.split(/[\\/]/).includes("..")
  ) {
    return null;
  }
  const root = path.resolve(repoRoot);
  const resolved = path.resolve(root, relPath);
  const rel = path.relative(root, resolved);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    return null;
  }
  if (!fs.existsSync(resolved)) return null;

  // Verify exact path casing segment-by-segment (Windows is case-insensitive, CI is Linux).
  let cur = root;
  for (const seg of rel.split(path.sep)) {
    let entries = dirCache.get(cur);
    if (!entries) {
      entries = new Set(fs.readdirSync(cur));
      dirCache.set(cur, entries);
    }
    if (!entries.has(seg)) {
      return null;
    }
    cur = path.join(cur, seg);
  }

  return resolved;
}

function bindingHasName(name: ts.BindingName, symbol: string): boolean {
  if (ts.isIdentifier(name)) {
    return name.text === symbol;
  }
  if (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name)) {
    for (const el of name.elements) {
      if (ts.isBindingElement(el) && bindingHasName(el.name, symbol)) {
        return true;
      }
    }
  }
  return false;
}

export function loadCheckContext(repoRoot: string): CheckContext {
  const decisionIds = new Set<string>();
  const changelogPath = path.join(repoRoot, "docs", "changelogs.html");
  if (fs.existsSync(changelogPath)) {
    const html = fs.readFileSync(changelogPath, "utf8");
    const re = /id:\s*["'](D-\d+)["']/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(html)) !== null) {
      decisionIds.add(match[1]);
    }
  }

  const endpoints = new Set<string>();
  const matrixPath = path.join(repoRoot, "docs", "api", "permission-matrix.json");
  if (fs.existsSync(matrixPath)) {
    const raw = JSON.parse(fs.readFileSync(matrixPath, "utf8")) as {
      handlers?: Array<{ method?: string; path?: string }>;
    };
    for (const h of raw.handlers ?? []) {
      if (h.method && h.path) {
        endpoints.add(`${h.method.toUpperCase()} ${h.path}`);
      }
    }
  }

  const schemaModels = new Set<string>();
  const schemaPath = path.join(repoRoot, "prisma", "schema.prisma");
  if (fs.existsSync(schemaPath)) {
    const schema = fs.readFileSync(schemaPath, "utf8");
    const re = /^(?:model|enum)\s+(\w+)\s*\{/gm;
    let match: RegExpExecArray | null;
    while ((match = re.exec(schema)) !== null) {
      schemaModels.add(match[1]);
    }
  }

  const dirCache = new Map<string, Set<string>>();
  const astCache = new Map<string, ts.SourceFile | null>();
  function getSourceFile(relPath: string): ts.SourceFile | null {
    const absPath = resolveInsideRepo(repoRoot, relPath, dirCache);
    if (!absPath) return null;
    const normalized = relPath.replace(/\\/g, "/");
    if (astCache.has(normalized)) {
      return astCache.get(normalized) ?? null;
    }
    if (!fs.statSync(absPath).isFile()) {
      astCache.set(normalized, null);
      return null;
    }
    const content = fs.readFileSync(absPath, "utf8");
    const sf = ts.createSourceFile(absPath, content, ts.ScriptTarget.Latest, true);
    astCache.set(normalized, sf);
    return sf;
  }

  function countMatchingTests(filePath: string, segments: string[]): number {
    if (segments.length === 0) return 0;
    const sf = getSourceFile(filePath);
    if (!sf) return 0;
    const describeStack: string[] = [];
    const describeSegs = segments.slice(0, -1);
    const finalSeg = segments[segments.length - 1];
    let count = 0;

    function matchesDescribeStack(): boolean {
      let di = 0;
      for (const seg of describeSegs) {
        while (di < describeStack.length && !describeStack[di].includes(seg)) {
          di++;
        }
        if (di >= describeStack.length) return false;
        di++;
      }
      return true;
    }

    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && node.arguments.length > 0) {
        const kind = getTestCallKind(node.expression);
        if (kind !== null && isSkippedOrTodo(node.expression)) {
          return;
        }
        const first = node.arguments[0];
        const title =
          ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first)
            ? first.text
            : null;
        if (kind === "describe" && title !== null) {
          describeStack.push(title);
          for (const arg of node.arguments) {
            visit(arg);
          }
          describeStack.pop();
          return;
        }
        if (kind === "test" && title !== null) {
          if (title.includes(finalSeg) && matchesDescribeStack()) {
            count++;
          }
          return;
        }
      }
      ts.forEachChild(node, visit);
    }

    visit(sf);
    return count;
  }

  return {
    repoRoot,
    decisionIds,
    endpoints,
    schemaModels,
    fileExists(filePath: string): boolean {
      const absPath = resolveInsideRepo(repoRoot, filePath, dirCache);
      return absPath !== null && fs.statSync(absPath).isFile();
    },
    hasTopLevelSymbol(filePath: string, symbol: string): boolean {
      const sf = getSourceFile(filePath);
      if (!sf) return false;
      for (const stmt of sf.statements) {
        if (
          (ts.isFunctionDeclaration(stmt) ||
            ts.isClassDeclaration(stmt) ||
            ts.isInterfaceDeclaration(stmt) ||
            ts.isTypeAliasDeclaration(stmt) ||
            ts.isEnumDeclaration(stmt)) &&
          stmt.name?.text === symbol
        ) {
          return true;
        }
        if (ts.isVariableStatement(stmt)) {
          for (const decl of stmt.declarationList.declarations) {
            if (bindingHasName(decl.name, symbol)) {
              return true;
            }
          }
        }
        if (
          ts.isExportDeclaration(stmt) &&
          stmt.exportClause &&
          ts.isNamedExports(stmt.exportClause)
        ) {
          for (const el of stmt.exportClause.elements) {
            if (el.name.text === symbol || el.propertyName?.text === symbol) {
              return true;
            }
          }
        }
      }
      return false;
    },
    countMatchingTests,
  };
}

function findMatchingTemplateEndpoint(
  candidate: string,
  endpoints: ReadonlySet<string>,
): string | null {
  const spaceIdx = candidate.indexOf(" ");
  if (spaceIdx < 0) return null;
  const method = candidate.slice(0, spaceIdx).toUpperCase();
  const reqPath = candidate.slice(spaceIdx + 1);
  for (const ep of endpoints) {
    const epSpace = ep.indexOf(" ");
    if (epSpace < 0) continue;
    const epMethod = ep.slice(0, epSpace);
    const epPath = ep.slice(epSpace + 1);
    if (epMethod !== method || !epPath.includes("{")) continue;
    const pattern =
      "^" +
      epPath
        .replace(/[.*+?^${}()|[\]\\]/g, (ch) => {
          if (ch === "{" || ch === "}") return ch;
          return "\\" + ch;
        })
        .replace(/\{[^}]+\}/g, "[^/]+") +
      "$";
    if (new RegExp(pattern).test(reqPath)) {
      return ep;
    }
  }
  return null;
}

function validateEndpoint(ep: string, file: string, ctx: CheckContext, issues: SpecIssue[]): void {
  const normalized = ep.trim().replace(/^([a-z]+)\s+/i, (_, m: string) => `${m.toUpperCase()} `);
  if (ctx.endpoints.has(normalized)) return;
  const match = findMatchingTemplateEndpoint(normalized, ctx.endpoints);
  if (match) {
    issues.push({
      file,
      message: `Endpoint "${normalized}" not found in permission-matrix.json (use template path "${match}" with {id} placeholder)`,
    });
  } else {
    issues.push({
      file,
      message: `Endpoint "${normalized}" not found in permission-matrix.json`,
    });
  }
}

function validateEvidenceLine(
  rawLine: string,
  file: string,
  ctx: CheckContext,
  issues: SpecIssue[],
): "test" | "code" | "decision" | "endpoint" | null {
  const trimmed = rawLine.trim();
  const m = trimmed.match(/^(?:-\s+|Source:\s+)(code|test|decision|endpoint):\s*(.+)$/);
  if (!m) return null;
  const kind = m[1] as "code" | "test" | "decision" | "endpoint";
  const value = m[2].trim();

  if (kind === "code") {
    const hashIdx = value.indexOf("#");
    if (hashIdx < 0) {
      issues.push({ file, message: `Invalid code evidence "${value}" (expected <path>#<symbol>)` });
      return kind;
    }
    const filePath = value.slice(0, hashIdx).trim();
    const symbol = value.slice(hashIdx + 1).trim();
    if (!ctx.fileExists(filePath)) {
      issues.push({ file, message: `Code evidence file not found: "${filePath}"` });
    } else if (!ctx.hasTopLevelSymbol(filePath, symbol)) {
      issues.push({
        file,
        message: `Top-level symbol "${symbol}" not found in "${filePath}"`,
      });
    }
    return kind;
  }

  if (kind === "test") {
    const parts = value
      .split("›")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length < 2) {
      issues.push({
        file,
        message: `Invalid test evidence "${value}" (expected <path> › [<describe> › ]<test title>)`,
      });
      return kind;
    }
    const filePath = parts[0];
    const segments = parts.slice(1);
    if (!ctx.fileExists(filePath)) {
      issues.push({ file, message: `Test evidence file not found: "${filePath}"` });
    } else {
      const matchCount = ctx.countMatchingTests(filePath, segments);
      if (matchCount !== 1) {
        issues.push({
          file,
          message: `Test evidence "${segments.join(" › ")}" in "${filePath}" matched ${matchCount} test(s) (expected exactly 1)`,
        });
      }
    }
    return kind;
  }

  if (kind === "decision") {
    if (!ctx.decisionIds.has(value)) {
      issues.push({ file, message: `Decision "${value}" not found in docs/changelogs.html` });
    }
    return kind;
  }

  if (kind === "endpoint") {
    validateEndpoint(value, file, ctx, issues);
    return kind;
  }

  return null;
}

export interface SpecCheckStats {
  scenarios: number;
  evidenceLines: number;
}

export function checkSpecSource(
  file: string,
  source: string,
  ctx: CheckContext,
  seenIds?: Map<string, string>,
  statsOut?: SpecCheckStats,
): SpecIssue[] {
  const issues: SpecIssue[] = [];
  const text = source.replace(/\r\n/g, "\n");
  const lines = text.split("\n");
  const localIds = seenIds ?? new Map<string, string>();

  let inFence = false;
  const isFenced = lines.map((line) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return true;
    }
    return inFence;
  });

  function registerId(id: string) {
    const existing = localIds.get(id);
    if (existing) {
      issues.push({
        file,
        message: `Duplicate ID "${id}" (already defined in ${existing})`,
      });
    } else {
      localIds.set(id, file);
    }
  }

  // 1. Header check
  const titleLine = lines.find((l, idx) => !isFenced[idx] && /^#\s+F-\d+\s+\S/.test(l));
  if (!titleLine) {
    issues.push({ file, message: `Missing "# F-NNN <Title>" header` });
  }
  if (!/^Domain:\s+\S/m.test(text)) {
    issues.push({ file, message: `Missing "Domain: ..." line` });
  }
  if (!/^Status:\s+as-is\s+\(verified\s+\d{4}-\d{2}-\d{2}\)/m.test(text)) {
    issues.push({ file, message: `Missing "Status: as-is (verified YYYY-MM-DD)" line` });
  }

  // 2. Section presence & order (ignoring fenced code blocks)
  const sectionLineIndices = new Map<string, number>();
  for (let i = 0; i < lines.length; i++) {
    if (isFenced[i]) continue;
    const trimmed = lines[i].trim();
    if ((REQUIRED_SECTIONS as readonly string[]).includes(trimmed)) {
      if (!sectionLineIndices.has(trimmed)) {
        sectionLineIndices.set(trimmed, i);
      } else {
        issues.push({ file, message: `Duplicate section "${trimmed}"` });
      }
    }
  }

  let prevIdx = -1;
  for (const sec of REQUIRED_SECTIONS) {
    const idx = sectionLineIndices.get(sec);
    if (idx === undefined) {
      issues.push({ file, message: `Missing required section "${sec}"` });
    } else if (idx < prevIdx) {
      issues.push({ file, message: `Section "${sec}" is out of order` });
    } else {
      prevIdx = idx;
    }
  }

  function getSectionLines(sec: string): Array<{ line: string; fenced: boolean }> {
    const start = sectionLineIndices.get(sec);
    if (start === undefined) return [];
    let end = lines.length;
    for (let i = start + 1; i < lines.length; i++) {
      if (!isFenced[i] && lines[i].trimStart().startsWith("## ")) {
        end = i;
        break;
      }
    }
    const result: Array<{ line: string; fenced: boolean }> = [];
    for (let i = start + 1; i < end; i++) {
      result.push({ line: lines[i], fenced: isFenced[i] });
    }
    return result;
  }

  function scanEvidenceLines(entries: Array<{ line: string; fenced: boolean }>): {
    testOrCodeCount: number;
    totalEvidenceCount: number;
  } {
    let inEvidence = false;
    let evidenceIndent = 0;
    let testOrCodeCount = 0;
    let totalEvidenceCount = 0;

    for (const { line, fenced } of entries) {
      if (fenced) continue;
      const trimmed = line.trim();
      const evMatch = line.match(/^(\s*)Evidence:\s*$/);
      if (evMatch) {
        inEvidence = true;
        evidenceIndent = evMatch[1].length;
        continue;
      }
      if (!inEvidence) continue;
      if (trimmed === "") continue;
      const indentMatch = line.match(/^(\s*)/);
      const indent = indentMatch ? indentMatch[1].length : 0;
      if (evidenceIndent > 0 && indent < evidenceIndent && /^[-*+]\s+/.test(trimmed)) {
        inEvidence = false;
        continue;
      }
      if (/^[-*+]\s+/.test(trimmed)) {
        if (/^-\s+(code|test|decision|endpoint):/.test(trimmed)) {
          const kind = validateEvidenceLine(line, file, ctx, issues);
          if (kind) {
            totalEvidenceCount++;
            if (statsOut) statsOut.evidenceLines++;
            if (kind === "test" || kind === "code") {
              testOrCodeCount++;
            }
          }
        } else {
          issues.push({
            file,
            message: `Invalid evidence bullet "${trimmed}" inside Evidence: block`,
          });
        }
      } else {
        inEvidence = false;
      }
    }
    return { testOrCodeCount, totalEvidenceCount };
  }

  // 3. Roles table check
  const rolesLines = getSectionLines("## Roles");
  const seenRoles = new Set<string>();
  const rolesTableAccess = new Map<string, string>();
  for (const { line, fenced } of rolesLines) {
    if (fenced) continue;
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    const cells = trimmed
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells.length < 2) continue;
    const roleCell = cells[0].replace(/`/g, "").toLowerCase();
    if (roleCell === "role" || /^-+$/.test(roleCell)) continue;
    if (!VALID_ROLES.has(roleCell)) {
      issues.push({ file, message: `Unknown role "${cells[0]}" in ## Roles table` });
      continue;
    }
    seenRoles.add(roleCell);
    rolesTableAccess.set(roleCell, cells[1]);
    if (!cells[1]) {
      issues.push({ file, message: `Role "${roleCell}" has an empty cell in ## Roles table` });
    }
  }
  for (const reqRole of REQUIRED_ROLES) {
    if (!seenRoles.has(reqRole)) {
      issues.push({ file, message: `Missing required role "${reqRole}" in ## Roles table` });
    }
  }

  // 4. Rules check
  const rulesLines = getSectionLines("## Rules");
  const ruleBlocks: Array<{ id: string; body: Array<{ line: string; fenced: boolean }> }> = [];
  let currentRule: { id: string; body: Array<{ line: string; fenced: boolean }> } | null = null;
  for (const entry of rulesLines) {
    if (!entry.fenced) {
      const idMatch = entry.line.match(/\b(BR-\d+-\d+)\b/);
      if (idMatch) {
        if (currentRule) ruleBlocks.push(currentRule);
        currentRule = { id: idMatch[1], body: [entry] };
        continue;
      }
    }
    if (currentRule) currentRule.body.push(entry);
  }
  if (currentRule) ruleBlocks.push(currentRule);

  for (const rule of ruleBlocks) {
    registerId(rule.id);
    const { totalEvidenceCount } = scanEvidenceLines(rule.body);
    if (totalEvidenceCount === 0) {
      issues.push({
        file,
        message: `Rule ${rule.id} needs at least one evidence line`,
      });
    }
  }

  // 5. Scenarios check
  const scenarioLines = getSectionLines("## Scenarios");
  const scenarioBlocks: Array<{ id: string; body: Array<{ line: string; fenced: boolean }> }> = [];
  let currentScenario: { id: string; body: Array<{ line: string; fenced: boolean }> } | null = null;
  for (const entry of scenarioLines) {
    if (!entry.fenced) {
      const headingMatch = entry.line.match(/^###\s+(S-\d+-\d+)\b/);
      if (headingMatch) {
        if (currentScenario) scenarioBlocks.push(currentScenario);
        currentScenario = { id: headingMatch[1], body: [] };
        continue;
      }
    }
    if (currentScenario) {
      currentScenario.body.push(entry);
    }
  }
  if (currentScenario) scenarioBlocks.push(currentScenario);

  if (sectionLineIndices.has("## Scenarios") && scenarioBlocks.length === 0) {
    issues.push({ file, message: `No scenarios found under "## Scenarios"` });
  }

  // Reject scenario headings (### S-NNN-N) outside "## Scenarios"
  let currentSection: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    if (isFenced[i]) continue;
    const line = lines[i];
    if (line.trimStart().startsWith("## ")) {
      currentSection = line.trim();
      continue;
    }
    const headingMatch = line.match(/^###\s+(S-\d+-\d+)\b/);
    if (headingMatch && currentSection !== "## Scenarios") {
      const location = currentSection ? `in "${currentSection}"` : "before any section";
      issues.push({
        file,
        message: `Scenario heading "${headingMatch[1]}" found outside "## Scenarios" (${location})`,
      });
    }
  }

  for (const sc of scenarioBlocks) {
    if (statsOut) statsOut.scenarios++;
    registerId(sc.id);

    const roleLine = sc.body.find((e) => !e.fenced && /^Role:\s*/.test(e.line))?.line;
    if (!roleLine) {
      issues.push({ file, message: `Scenario ${sc.id} is missing "Role: ..."` });
    } else {
      const roleVal = roleLine.replace(/^Role:\s*/, "").trim();
      const roles = roleVal
        .split(",")
        .map((r) => r.trim())
        .filter(Boolean);
      if (roles.length === 0) {
        issues.push({ file, message: `Scenario ${sc.id} has empty "Role:"` });
      }
      const idPattern = new RegExp(`\\b${sc.id}\\b`);
      for (const r of roles) {
        if (!VALID_ROLES.has(r)) {
          issues.push({
            file,
            message: `Scenario ${sc.id} has unknown role "${r}"`,
          });
        } else {
          const accessCell = rolesTableAccess.get(r);
          if (!accessCell || !idPattern.test(accessCell)) {
            issues.push({
              file,
              message: `Scenario ${sc.id} lists role "${r}" which does not reference ${sc.id} in ## Roles`,
            });
          }
        }
      }
    }

    const hasGiven = sc.body.some((e) => !e.fenced && /^Given\s+\S/.test(e.line));
    const hasWhen = sc.body.some((e) => !e.fenced && /^When\s+\S/.test(e.line));
    const hasThen = sc.body.some((e) => !e.fenced && /^Then\s+\S/.test(e.line));
    if (!hasGiven) issues.push({ file, message: `Scenario ${sc.id} is missing "Given ..."` });
    if (!hasWhen) issues.push({ file, message: `Scenario ${sc.id} is missing "When ..."` });
    if (!hasThen) issues.push({ file, message: `Scenario ${sc.id} is missing "Then ..."` });

    const { testOrCodeCount } = scanEvidenceLines(sc.body);
    if (testOrCodeCount === 0) {
      issues.push({
        file,
        message: `Scenario ${sc.id} needs at least one test: or code: evidence line`,
      });
    }
  }

  // 6. Endpoints table check + prose METHOD /api/... check (C5)
  const endpointLines = getSectionLines("## Endpoints");
  for (const { line, fenced } of endpointLines) {
    if (fenced) continue;
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    const cells = trimmed
      .split("|")
      .slice(1, -1)
      .map((c) => c.trim().replace(/`/g, ""));
    if (cells.length === 0) continue;
    if (/^-+$/.test(cells[0])) continue;
    const combined = cells.join(" ");
    const epMatch = combined.match(/\b(GET|POST|PUT|PATCH|DELETE)\s+(\/api\/[^\s|]+)/i);
    if (epMatch) {
      validateEndpoint(`${epMatch[1].toUpperCase()} ${epMatch[2]}`, file, ctx, issues);
    }
  }

  const epStart = sectionLineIndices.get("## Endpoints");
  let epEnd = lines.length;
  if (epStart !== undefined) {
    for (let i = epStart + 1; i < lines.length; i++) {
      if (!isFenced[i] && lines[i].trimStart().startsWith("## ")) {
        epEnd = i;
        break;
      }
    }
  }
  const proseEndpointRe = /\b(GET|POST|PUT|PATCH|DELETE)\s+(\/api\/[^\s`|),.;:'"]+)/gi;
  for (let i = 0; i < lines.length; i++) {
    if (isFenced[i]) continue;
    if (epStart !== undefined && i > epStart && i < epEnd) continue;
    if (/^\s*-\s+(endpoint|test):/.test(lines[i])) continue;
    let m: RegExpExecArray | null;
    while ((m = proseEndpointRe.exec(lines[i])) !== null) {
      validateEndpoint(`${m[1].toUpperCase()} ${m[2]}`, file, ctx, issues);
    }
  }

  // 7. UI surfaces check (R6, T3)
  const uiLines = getSectionLines("## UI surfaces");
  const uiEvidence = scanEvidenceLines(uiLines);
  const hasNoneApiOnly = uiLines.some((e) => !e.fenced && e.line.includes("None — API only."));
  if (
    sectionLineIndices.has("## UI surfaces") &&
    uiEvidence.totalEvidenceCount === 0 &&
    !hasNoneApiOnly
  ) {
    issues.push({
      file,
      message: `Section "## UI surfaces" needs at least one evidence line or "None — API only."`,
    });
  }

  // 8. Data check (C6)
  const dataLines = getSectionLines("## Data");
  for (const { line, fenced } of dataLines) {
    if (fenced) continue;
    const m = line.match(/^\s*-\s+`?([A-Za-z_][A-Za-z0-9_]*)`?\s*$/);
    if (m) {
      const modelName = m[1];
      if (!ctx.schemaModels.has(modelName)) {
        issues.push({
          file,
          message: `Unknown Prisma model or enum "${modelName}" in ## Data`,
        });
      }
    }
  }

  // 9. Open questions IDs & evidence check
  const oqLines = getSectionLines("## Open questions");
  for (const { line, fenced } of oqLines) {
    if (fenced) continue;
    const oqMatch = line.match(/\b(OQ-\d+-\d+)\b/);
    if (oqMatch) {
      registerId(oqMatch[1]);
    }
  }
  scanEvidenceLines(oqLines);

  return issues;
}

export function checkGlossarySource(
  file: string,
  source: string,
  ctx: CheckContext,
  statsOut?: SpecCheckStats,
): SpecIssue[] {
  const issues: SpecIssue[] = [];
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  for (const line of lines) {
    if (/^\s*(?:-\s+|Source:\s+)(code|test|decision|endpoint):/.test(line)) {
      const kind = validateEvidenceLine(line, file, ctx, issues);
      if (kind && statsOut) statsOut.evidenceLines++;
    }
  }
  return issues;
}

export function checkAllWithStats(repoRoot: string): {
  issues: SpecIssue[];
  filesChecked: number;
  scenarios: number;
  evidenceLines: number;
} {
  const ctx = loadCheckContext(repoRoot);
  const issues: SpecIssue[] = [];
  const seenIds = new Map<string, string>();
  const stats: SpecCheckStats = { scenarios: 0, evidenceLines: 0 };
  let filesChecked = 0;

  const featuresDir = path.join(repoRoot, "docs", "product", "features");
  if (fs.existsSync(featuresDir)) {
    const entries = fs
      .readdirSync(featuresDir)
      .filter((f) => f.endsWith(".md") && f !== "_template.md")
      .sort();
    for (const entry of entries) {
      const relPath = path.posix.join("docs/product/features", entry);
      const content = fs.readFileSync(path.join(featuresDir, entry), "utf8");
      filesChecked++;
      issues.push(...checkSpecSource(relPath, content, ctx, seenIds, stats));
    }
  }

  const glossaryPath = path.join(repoRoot, "GLOSSARY.md");
  if (fs.existsSync(glossaryPath)) {
    const content = fs.readFileSync(glossaryPath, "utf8");
    filesChecked++;
    issues.push(...checkGlossarySource("GLOSSARY.md", content, ctx, stats));
  }

  return {
    issues,
    filesChecked,
    scenarios: stats.scenarios,
    evidenceLines: stats.evidenceLines,
  };
}

export function checkAll(repoRoot: string): SpecIssue[] {
  return checkAllWithStats(repoRoot).issues;
}

function main(): void {
  const result = checkAllWithStats(process.cwd());
  if (result.issues.length > 0) {
    const byFile = new Map<string, string[]>();
    for (const issue of result.issues) {
      const list = byFile.get(issue.file) ?? [];
      list.push(issue.message);
      byFile.set(issue.file, list);
    }
    for (const [file, msgs] of byFile) {
      console.error(`\n${file}:`);
      for (const msg of msgs) {
        console.error(`  - ${msg}`);
      }
    }
    console.error(`\n${result.issues.length} issue(s)`);
    process.exit(1);
  }
  console.log(
    `All specs OK (${result.filesChecked} files, ${result.scenarios} scenarios, ${result.evidenceLines} evidence lines)`,
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
) {
  main();
}
