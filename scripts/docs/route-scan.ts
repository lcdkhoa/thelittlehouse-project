import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { GUARD_CATALOG, ROUTE_ANNOTATIONS } from "./api-guards";
import { BETTER_AUTH_ROUTE, findHandlerExports, listRouteHandlers } from "./route-files";
import type {
  AuthStatus,
  GuardCall,
  GuardEntry,
  MatrixRow,
  RouteAnnotation,
  RouteHandler,
} from "./types";

function collectImportedCatalog(
  sf: ts.SourceFile,
  catalog: readonly GuardEntry[],
): Map<string, GuardEntry> {
  const byModuleAndName = new Map<string, GuardEntry>();
  for (const entry of catalog) {
    byModuleAndName.set(`${entry.module}::${entry.name}`, entry);
  }

  const imported = new Map<string, GuardEntry>();
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) continue;
    const mod = stmt.moduleSpecifier.text;
    const nb = stmt.importClause?.namedBindings;
    if (!nb || !ts.isNamedImports(nb)) continue;

    for (const el of nb.elements) {
      const exportedName = (el.propertyName ?? el.name).text;
      const localName = el.name.text;
      const entry = byModuleAndName.get(`${mod}::${exportedName}`);
      if (entry) {
        imported.set(localName, entry);
      }
    }
  }
  return imported;
}

interface LocalHelper {
  body: ts.ConciseBody;
  isAsync: boolean;
}

function hasAsyncModifier(node: ts.Node): boolean {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return Boolean(modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword));
}

function hasPromiseReturnType(
  node: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression,
): boolean {
  return Boolean(
    node.type &&
    ts.isTypeReferenceNode(node.type) &&
    ts.isIdentifier(node.type.typeName) &&
    node.type.typeName.text === "Promise",
  );
}

function bodyReturnsAsyncCall(
  body: ts.ConciseBody,
  isAsyncCallee: (name: string) => boolean,
): boolean {
  function isAsyncCallExpr(expr: ts.Expression): boolean {
    const { expr: unwrapped } = unwrapDirectExpr(expr);
    return (
      ts.isCallExpression(unwrapped) &&
      ts.isIdentifier(unwrapped.expression) &&
      isAsyncCallee(unwrapped.expression.text)
    );
  }

  if (!ts.isBlock(body)) {
    return isAsyncCallExpr(body);
  }

  let found = false;
  function walk(node: ts.Node): void {
    if (found || isNestedFunctionBoundary(node)) return;
    if (ts.isReturnStatement(node) && node.expression && isAsyncCallExpr(node.expression)) {
      found = true;
      return;
    }
    ts.forEachChild(node, walk);
  }
  walk(body);
  return found;
}

function collectLocalHelpers(
  sf: ts.SourceFile,
  handlerNames: Set<string>,
  importedCatalog: Map<string, GuardEntry>,
): Map<string, LocalHelper> {
  const helpers = new Map<string, LocalHelper>();

  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name && stmt.body) {
      if (!handlerNames.has(stmt.name.text)) {
        helpers.set(stmt.name.text, {
          body: stmt.body,
          isAsync: hasAsyncModifier(stmt) || hasPromiseReturnType(stmt),
        });
      }
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
        if (handlerNames.has(decl.name.text)) continue;
        if (ts.isArrowFunction(decl.initializer) || ts.isFunctionExpression(decl.initializer)) {
          helpers.set(decl.name.text, {
            body: decl.initializer.body,
            isAsync: hasAsyncModifier(decl.initializer) || hasPromiseReturnType(decl.initializer),
          });
        }
      }
    }
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const helper of helpers.values()) {
      if (helper.isAsync) continue;
      const returnsAsync = bodyReturnsAsyncCall(helper.body, (name) => {
        const entry = importedCatalog.get(name);
        if (entry?.async) return true;
        return Boolean(helpers.get(name)?.isAsync);
      });
      if (returnsAsync) {
        helper.isAsync = true;
        changed = true;
      }
    }
  }

  return helpers;
}

function extractStringLiteral(node: ts.Expression | undefined): string | undefined {
  if (!node) return undefined;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return undefined;
}

function extractActionLiteral(node: ts.Expression | undefined): string | undefined {
  const single = extractStringLiteral(node);
  if (single !== undefined) return single;
  if (node && ts.isConditionalExpression(node)) {
    const whenTrue = extractStringLiteral(node.whenTrue);
    const whenFalse = extractStringLiteral(node.whenFalse);
    if (whenTrue !== undefined && whenFalse !== undefined) {
      return `${whenTrue}|${whenFalse}`;
    }
  }
  return undefined;
}

function extractObjectKeys(node: ts.Expression | undefined): string[] | undefined {
  if (!node || !ts.isObjectLiteralExpression(node)) return undefined;
  const keys: string[] = [];
  for (const prop of node.properties) {
    if (ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) {
      if (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) {
        keys.push(prop.name.text);
      }
    }
  }
  return keys.length > 0 ? keys : undefined;
}

function buildGuardCall(
  entry: GuardEntry,
  callExpr: ts.CallExpression,
  unconditional: boolean,
  via: readonly string[],
): GuardCall {
  const call: GuardCall = {
    name: entry.name,
    kind: entry.kind,
    unconditional,
  };

  if (entry.name === "requirePermission") {
    const action = extractActionLiteral(callExpr.arguments[1]);
    const resource = extractStringLiteral(callExpr.arguments[2]);
    const scope = extractObjectKeys(callExpr.arguments[3]);
    if (action !== undefined) call.action = action;
    if (resource !== undefined) call.resource = resource;
    if (scope !== undefined) call.scope = scope;
  }

  if (via.length > 0) {
    call.via = [...via];
  }

  return call;
}

function unwrapDirectExpr(expr: ts.Expression): {
  expr: ts.Expression;
  awaited: boolean;
  unary: boolean;
} {
  let cur = expr;
  let awaited = false;
  let unary = false;
  while (true) {
    if (ts.isParenthesizedExpression(cur)) {
      cur = cur.expression;
    } else if (ts.isAwaitExpression(cur)) {
      awaited = true;
      cur = cur.expression;
    } else if (ts.isPrefixUnaryExpression(cur)) {
      unary = true;
      awaited = false;
      cur = cur.operand;
    } else {
      break;
    }
  }
  return { expr: cur, awaited, unary };
}

function hasErrorStatusArg(args: readonly ts.Expression[] | undefined): boolean {
  const init = args?.[1];
  if (!init || !ts.isObjectLiteralExpression(init)) return false;
  let lastStatusIdx = -1;
  let lastStatusCode: number | undefined;
  for (let i = 0; i < init.properties.length; i++) {
    const prop = init.properties[i];
    if (ts.isSpreadAssignment(prop)) {
      if (lastStatusIdx !== -1) {
        lastStatusCode = undefined;
      }
      continue;
    }
    if (!ts.isPropertyAssignment(prop)) {
      if (ts.isShorthandPropertyAssignment(prop) && prop.name.text === "status") {
        lastStatusIdx = i;
        lastStatusCode = undefined;
      }
      continue;
    }
    if (ts.isComputedPropertyName(prop.name)) {
      return false;
    }
    if (
      (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) &&
      prop.name.text === "status"
    ) {
      lastStatusIdx = i;
      lastStatusCode = ts.isNumericLiteral(prop.initializer)
        ? Number(prop.initializer.text)
        : undefined;
    }
  }
  return lastStatusCode !== undefined && lastStatusCode >= 400 && lastStatusCode <= 599;
}

function isLiteralValue(expr: ts.Expression): boolean {
  if (
    ts.isStringLiteral(expr) ||
    ts.isNoSubstitutionTemplateLiteral(expr) ||
    ts.isNumericLiteral(expr) ||
    expr.kind === ts.SyntaxKind.TrueKeyword ||
    expr.kind === ts.SyntaxKind.FalseKeyword ||
    expr.kind === ts.SyntaxKind.NullKeyword ||
    (ts.isIdentifier(expr) && expr.text === "undefined")
  ) {
    return true;
  }
  if (ts.isObjectLiteralExpression(expr)) {
    return expr.properties.every(
      (p) =>
        ts.isPropertyAssignment(p) &&
        !ts.isComputedPropertyName(p.name) &&
        isLiteralValue(p.initializer),
    );
  }
  return false;
}

function isStaticErrorBodyArg(arg: ts.Expression | undefined): boolean {
  if (!arg) return true;
  if (
    arg.kind === ts.SyntaxKind.NullKeyword ||
    (ts.isIdentifier(arg) && arg.text === "undefined") ||
    ts.isStringLiteral(arg) ||
    ts.isNoSubstitutionTemplateLiteral(arg)
  ) {
    return true;
  }
  if (ts.isObjectLiteralExpression(arg)) {
    return arg.properties.every(
      (p) =>
        ts.isPropertyAssignment(p) &&
        !ts.isComputedPropertyName(p.name) &&
        isLiteralValue(p.initializer),
    );
  }
  return false;
}

function isErrorReturnExpr(expr: ts.Expression, allowedErrorVar?: string): boolean {
  let cur = expr;
  while (ts.isParenthesizedExpression(cur) || ts.isAwaitExpression(cur)) {
    cur = cur.expression;
  }
  if (allowedErrorVar && ts.isIdentifier(cur) && cur.text === allowedErrorVar) {
    return true;
  }
  if (ts.isNewExpression(cur) && ts.isIdentifier(cur.expression)) {
    const ctor = cur.expression.text;
    if (
      (ctor === "NextResponse" || ctor === "Response") &&
      isStaticErrorBodyArg(cur.arguments?.[0]) &&
      hasErrorStatusArg(cur.arguments)
    ) {
      return true;
    }
  }
  if (ts.isCallExpression(cur)) {
    if (
      ts.isIdentifier(cur.expression) &&
      (cur.expression.text === "handleApiError" || cur.expression.text === "jsonError")
    ) {
      return true;
    }
    if (
      ts.isPropertyAccessExpression(cur.expression) &&
      ts.isIdentifier(cur.expression.expression) &&
      (cur.expression.expression.text === "NextResponse" ||
        cur.expression.expression.text === "Response") &&
      cur.expression.name.text === "json" &&
      isStaticErrorBodyArg(cur.arguments[0]) &&
      hasErrorStatusArg(cur.arguments)
    ) {
      return true;
    }
  }
  return false;
}

function isNestedFunctionBoundary(node: ts.Node): boolean {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isClassDeclaration(node)
  );
}

function stmtAlwaysExitsError(stmt: ts.Statement, allowedErrorVar?: string): boolean {
  if (ts.isThrowStatement(stmt)) return true;
  if (ts.isReturnStatement(stmt)) {
    return Boolean(stmt.expression && isErrorReturnExpr(stmt.expression, allowedErrorVar));
  }
  if (ts.isBlock(stmt)) {
    for (const s of stmt.statements) {
      if (containsNonErrorReturn(s, allowedErrorVar)) return false;
      if (stmtAlwaysExitsError(s, allowedErrorVar)) return true;
    }
    return false;
  }
  if (ts.isIfStatement(stmt)) {
    return Boolean(
      stmt.elseStatement &&
      stmtAlwaysExitsError(stmt.thenStatement, allowedErrorVar) &&
      stmtAlwaysExitsError(stmt.elseStatement, allowedErrorVar),
    );
  }
  if (ts.isTryStatement(stmt)) {
    return Boolean(
      (stmtAlwaysExitsError(stmt.tryBlock, allowedErrorVar) &&
        (!stmt.catchClause || stmtAlwaysExitsError(stmt.catchClause.block, allowedErrorVar))) ||
      (stmt.finallyBlock && stmtAlwaysExitsError(stmt.finallyBlock, allowedErrorVar)),
    );
  }
  return false;
}

function catchHandlesOrThrows(catchClause: ts.CatchClause | undefined): boolean {
  if (!catchClause) return false;
  return stmtAlwaysExitsError(catchClause.block);
}

function containsNonErrorReturn(root: ts.Node, allowedErrorVar?: string): boolean {
  let found = false;
  function walk(node: ts.Node): void {
    if (found || isNestedFunctionBoundary(node)) return;
    if (ts.isReturnStatement(node)) {
      if (!node.expression || !isErrorReturnExpr(node.expression, allowedErrorVar)) {
        found = true;
        return;
      }
    }
    ts.forEachChild(node, walk);
  }
  walk(root);
  return found;
}

function isAssignmentOperator(kind: ts.SyntaxKind): boolean {
  return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
}

function targetAssignsVar(target: ts.Node, varName: string): boolean {
  if (ts.isIdentifier(target)) return target.text === varName;
  if (ts.isParenthesizedExpression(target)) return targetAssignsVar(target.expression, varName);
  if (ts.isArrayLiteralExpression(target)) {
    return target.elements.some((el) => targetAssignsVar(el, varName));
  }
  if (ts.isObjectLiteralExpression(target)) {
    return target.properties.some((prop) => {
      if (ts.isShorthandPropertyAssignment(prop)) return prop.name.text === varName;
      if (ts.isPropertyAssignment(prop)) return targetAssignsVar(prop.initializer, varName);
      if (ts.isSpreadAssignment(prop)) return targetAssignsVar(prop.expression, varName);
      return false;
    });
  }
  if (ts.isSpreadElement(target)) return targetAssignsVar(target.expression, varName);
  if (ts.isBinaryExpression(target) && target.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
    return targetAssignsVar(target.left, varName);
  }
  return false;
}

function bindingHasVar(name: ts.BindingName, varName: string): boolean {
  if (ts.isIdentifier(name)) return name.text === varName;
  return name.elements.some((el) =>
    ts.isBindingElement(el) ? bindingHasVar(el.name, varName) : false,
  );
}

function reassignsVar(root: ts.Node, varName: string): boolean {
  let found = false;
  function walk(node: ts.Node): void {
    if (found) return;
    if (
      (ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) &&
      node.name?.text === varName
    ) {
      found = true;
      return;
    }
    if (isNestedFunctionBoundary(node)) return;
    if (
      ts.isBinaryExpression(node) &&
      isAssignmentOperator(node.operatorToken.kind) &&
      targetAssignsVar(node.left, varName)
    ) {
      found = true;
      return;
    }
    if (
      (ts.isForOfStatement(node) || ts.isForInStatement(node)) &&
      !ts.isVariableDeclarationList(node.initializer) &&
      targetAssignsVar(node.initializer, varName)
    ) {
      found = true;
      return;
    }
    if (ts.isVariableDeclaration(node) && bindingHasVar(node.name, varName)) {
      found = true;
      return;
    }
    if (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken) &&
      ts.isIdentifier(node.operand) &&
      node.operand.text === varName
    ) {
      found = true;
      return;
    }
    ts.forEachChild(node, walk);
  }
  walk(root);
  return found;
}

function containsAnyReturn(root: ts.Node): boolean {
  let found = false;
  function walk(node: ts.Node): void {
    if (found || isNestedFunctionBoundary(node)) return;
    if (ts.isReturnStatement(node)) {
      found = true;
      return;
    }
    ts.forEachChild(node, walk);
  }
  walk(root);
  return found;
}

function varIsCheckedAndExited(varName: string, followingStmts: readonly ts.Statement[]): boolean {
  const next = followingStmts[0];
  if (!next) return false;
  if (ts.isReturnStatement(next) && next.expression) {
    let cur = next.expression;
    while (ts.isParenthesizedExpression(cur) || ts.isAwaitExpression(cur)) {
      cur = cur.expression;
    }
    return ts.isIdentifier(cur) && cur.text === varName;
  }
  if (
    ts.isIfStatement(next) &&
    ts.isIdentifier(next.expression) &&
    next.expression.text === varName
  ) {
    return (
      !reassignsVar(next.thenStatement, varName) &&
      stmtAlwaysExitsError(next.thenStatement, varName)
    );
  }
  return false;
}

function isNegatedExpr(expr: ts.Expression): boolean {
  let cur = expr;
  let negations = 0;
  while (true) {
    if (ts.isParenthesizedExpression(cur) || ts.isAwaitExpression(cur)) {
      cur = cur.expression;
    } else if (ts.isPrefixUnaryExpression(cur) && cur.operator === ts.SyntaxKind.ExclamationToken) {
      negations++;
      cur = cur.operand;
    } else {
      break;
    }
  }
  return negations % 2 === 1;
}

function scanBody(
  body: ts.ConciseBody,
  importedCatalog: Map<string, GuardEntry>,
  localHelpers: Map<string, LocalHelper>,
  parentUnconditional: boolean,
  canPropagateReturnExit: boolean,
  via: readonly string[],
  visited: ReadonlySet<string>,
  out: GuardCall[],
): void {
  function recordCall(
    callExpr: ts.CallExpression,
    unconditional: boolean,
    helperResultUsed = false,
  ): void {
    if (ts.isIdentifier(callExpr.expression)) {
      const calleeName = callExpr.expression.text;
      const entry = importedCatalog.get(calleeName);
      if (entry) {
        out.push(buildGuardCall(entry, callExpr, unconditional, via));
      } else if (localHelpers.has(calleeName) && !visited.has(calleeName)) {
        const helper = localHelpers.get(calleeName)!;
        const nextVisited = new Set(visited);
        nextVisited.add(calleeName);
        scanBody(
          helper.body,
          importedCatalog,
          localHelpers,
          unconditional,
          canPropagateReturnExit && helperResultUsed,
          [...via, calleeName],
          nextVisited,
          out,
        );
      }
    }
  }

  function visitConditional(node: ts.Node): void {
    if (ts.isCallExpression(node)) {
      recordCall(node, false);
    }
    ts.forEachChild(node, visitConditional);
  }

  function visitDirectExpr(
    expr: ts.Expression,
    allowUnconditional: boolean,
    booleanGateExits = false,
    returned = false,
    resultCheckedAndExited = false,
  ): void {
    const { expr: unwrapped, awaited, unary } = unwrapDirectExpr(expr);
    if (ts.isCallExpression(unwrapped)) {
      let effectiveUnconditional = allowUnconditional;
      const resultFlows = !unary && (returned || resultCheckedAndExited);
      if (ts.isIdentifier(unwrapped.expression)) {
        const name = unwrapped.expression.text;
        const entry = importedCatalog.get(name);
        if (entry && entry.kind === "gate") {
          const asyncOk = !entry.async || awaited || (returned && !unary);
          const boolOk = entry.returns !== "boolean" || booleanGateExits;
          const respOk = entry.returns !== "response" || (resultFlows && canPropagateReturnExit);
          effectiveUnconditional = allowUnconditional && asyncOk && boolOk && respOk;
        } else if (localHelpers.has(name)) {
          const helper = localHelpers.get(name)!;
          const asyncOk = !helper.isAsync || awaited || (returned && !unary);
          effectiveUnconditional = allowUnconditional && asyncOk;
        }
      }
      recordCall(unwrapped, effectiveUnconditional, resultFlows);
      visitConditional(unwrapped.expression);
      for (const arg of unwrapped.arguments) {
        visitConditional(arg);
      }
    } else {
      visitConditional(expr);
    }
  }

  function visitBlock(block: ts.Block, isUnconditional: boolean): void {
    if (!isUnconditional) {
      visitConditional(block);
      return;
    }

    let sawNonErrorReturn = false;
    for (let i = 0; i < block.statements.length; i++) {
      const stmt = block.statements[i];
      const canBeUnconditional = !sawNonErrorReturn;
      if (ts.isTryStatement(stmt)) {
        const tryUnconditional = canBeUnconditional && catchHandlesOrThrows(stmt.catchClause);
        visitBlock(stmt.tryBlock, tryUnconditional);
        if (stmt.catchClause) visitConditional(stmt.catchClause);
        if (stmt.finallyBlock) visitConditional(stmt.finallyBlock);
      } else if (ts.isIfStatement(stmt)) {
        const boolGateExits =
          isNegatedExpr(stmt.expression) &&
          stmtAlwaysExitsError(stmt.thenStatement) &&
          (canPropagateReturnExit || !containsAnyReturn(stmt.thenStatement));
        visitDirectExpr(stmt.expression, canBeUnconditional, boolGateExits);
        visitConditional(stmt.thenStatement);
        if (stmt.elseStatement) visitConditional(stmt.elseStatement);
      } else if (ts.isExpressionStatement(stmt)) {
        visitDirectExpr(stmt.expression, canBeUnconditional);
      } else if (ts.isReturnStatement(stmt) && stmt.expression) {
        visitDirectExpr(stmt.expression, canBeUnconditional, false, true);
      } else if (ts.isVariableStatement(stmt)) {
        const following = block.statements.slice(i + 1);
        for (const decl of stmt.declarationList.declarations) {
          if (decl.initializer) {
            const checked =
              stmt.declarationList.declarations.length === 1 &&
              ts.isIdentifier(decl.name) &&
              varIsCheckedAndExited(decl.name.text, following);
            visitDirectExpr(decl.initializer, canBeUnconditional, false, false, checked);
          }
        }
      } else {
        visitConditional(stmt);
      }

      if (containsNonErrorReturn(stmt)) {
        sawNonErrorReturn = true;
      }
    }
  }

  if (ts.isBlock(body)) {
    visitBlock(body, parentUnconditional);
  } else {
    visitDirectExpr(body, parentUnconditional, false, true);
  }
}

function classifyAuth(
  gates: readonly GuardCall[],
  catalogByName: Map<string, GuardEntry>,
): { auth: AuthStatus; authNote?: string } {
  let hasRequired = false;
  let hasConditional = false;
  let hasReadPermission = false;

  for (const call of gates) {
    const entry = catalogByName.get(call.name);
    if (!entry || entry.kind !== "gate") continue;

    let enforces = false;
    if (entry.enforcesAuth === true) {
      enforces = true;
    } else if (entry.enforcesAuth === "unless-read") {
      if (call.action !== undefined) {
        const branches = call.action.split("|");
        if (branches.includes("read")) {
          if (call.action === "read") hasReadPermission = true;
        } else {
          enforces = true;
        }
      }
    }

    if (enforces) {
      if (call.unconditional) {
        hasRequired = true;
      } else {
        hasConditional = true;
      }
    }
  }

  if (hasRequired) return { auth: "required" };
  if (hasConditional) return { auth: "conditional" };
  if (hasReadPermission) {
    return { auth: "none detected", authNote: "read is public in requirePermission" };
  }
  return { auth: "none detected" };
}

function bodyUsesSearchParams(
  body: ts.ConciseBody,
  localHelpers: Map<string, LocalHelper>,
  visited: ReadonlySet<string>,
): boolean {
  let found = false;
  function walk(node: ts.Node): void {
    if (found) return;
    if (ts.isIdentifier(node) && node.text === "searchParams") {
      found = true;
      return;
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text;
      if (localHelpers.has(name) && !visited.has(name)) {
        const nextVisited = new Set(visited);
        nextVisited.add(name);
        if (bodyUsesSearchParams(localHelpers.get(name)!.body, localHelpers, nextVisited)) {
          found = true;
          return;
        }
      }
    }
    ts.forEachChild(node, walk);
  }
  walk(body);
  return found;
}

export function scanRouteSource(
  file: string,
  source: string,
  catalog: readonly GuardEntry[],
): MatrixRow[] {
  const handlers = findHandlerExports(file, source);
  if (handlers.length === 0) return [];

  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const importedCatalog = collectImportedCatalog(sf, catalog);
  const catalogByName = new Map(catalog.map((e) => [e.name, e]));
  const handlerNames = new Set<string>(handlers.map((h) => h.method));
  const localHelpers = collectLocalHelpers(sf, handlerNames, importedCatalog);

  const handlerBodies = new Map<string, { wrapperCall?: GuardCall; body?: ts.ConciseBody }>();

  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name && handlerNames.has(stmt.name.text)) {
      handlerBodies.set(stmt.name.text, { body: stmt.body });
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !handlerNames.has(decl.name.text) || !decl.initializer) {
          continue;
        }
        const init = decl.initializer;
        if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
          handlerBodies.set(decl.name.text, { body: init.body });
        } else if (ts.isCallExpression(init)) {
          let wrapperCall: GuardCall | undefined;
          if (ts.isIdentifier(init.expression)) {
            const entry = importedCatalog.get(init.expression.text);
            if (entry) {
              wrapperCall = buildGuardCall(entry, init, true, []);
            }
          }
          const innerFn = init.arguments.find(
            (a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a),
          ) as ts.ArrowFunction | ts.FunctionExpression | undefined;
          handlerBodies.set(decl.name.text, {
            wrapperCall,
            body: innerFn?.body,
          });
        }
      }
    }
  }

  return handlers.map((h) => {
    const info = handlerBodies.get(h.method);
    const calls: GuardCall[] = [];
    if (info?.wrapperCall) {
      calls.push(info.wrapperCall);
    }
    let usesSearchParams = false;
    if (info?.body) {
      scanBody(info.body, importedCatalog, localHelpers, true, true, [], new Set(), calls);
      usesSearchParams = bodyUsesSearchParams(info.body, localHelpers, new Set());
    }

    const gates = calls.filter((c) => c.kind === "gate");
    const checks = calls.filter((c) => c.kind === "check");
    const { auth, authNote } = classifyAuth(gates, catalogByName);

    const row: MatrixRow = {
      ...h,
      auth,
      scannedAuth: auth,
      usesSearchParams,
      gates,
      checks,
    };
    if (authNote !== undefined) {
      row.authNote = authNote;
    }
    return row;
  });
}

export function applyAnnotations(
  rows: MatrixRow[],
  annotations: readonly RouteAnnotation[],
): MatrixRow[] {
  const byKey = new Map<string, RouteAnnotation>();
  for (const ann of annotations) {
    byKey.set(`${ann.method} ${ann.path}`, ann);
  }

  return rows.map((row) => {
    const ann = byKey.get(`${row.method} ${row.path}`);
    if (!ann) return row;
    return {
      ...row,
      auth: ann.kind,
      authNote: ann.reason,
    };
  });
}

export function buildMatrix(repoRoot: string): MatrixRow[] {
  const handlers = listRouteHandlers(repoRoot);
  const byFile = new Map<string, RouteHandler[]>();
  for (const h of handlers) {
    if (h.file === BETTER_AUTH_ROUTE) continue;
    let list = byFile.get(h.file);
    if (!list) {
      list = [];
      byFile.set(h.file, list);
    }
    list.push(h);
  }

  const rows: MatrixRow[] = [];
  for (const relFile of byFile.keys()) {
    const source = fs.readFileSync(path.join(repoRoot, relFile), "utf8");
    rows.push(...scanRouteSource(relFile, source, GUARD_CATALOG));
  }

  const annotated = applyAnnotations(rows, ROUTE_ANNOTATIONS);
  const order = new Map<string, number>();
  handlers.forEach((h, i) => order.set(`${h.method} ${h.path}`, i));
  annotated.sort((a, b) => {
    const ia = order.get(`${a.method} ${a.path}`) ?? 0;
    const ib = order.get(`${b.method} ${b.path}`) ?? 0;
    return ia - ib;
  });

  return annotated;
}
