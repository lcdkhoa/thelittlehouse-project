export interface PrismaField {
  name: string;
  type: string;
  list: boolean;
  optional: boolean;
  id: boolean;
  unique: boolean;
  relation?: { model: string; fields: string[]; references: string[] };
}

export interface PrismaModel {
  name: string;
  table?: string;
  fields: PrismaField[];
}

export interface PrismaEnum {
  name: string;
  values: string[];
}

export interface PrismaSchema {
  models: PrismaModel[];
  enums: PrismaEnum[];
}

function stripLineComment(line: string): string {
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && line[i - 1] !== "\\") {
      inQuotes = !inQuotes;
    } else if (!inQuotes && ch === "/" && line[i + 1] === "/") {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseIdentList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseRelation(rest: string, targetModel: string): PrismaField["relation"] | undefined {
  const idx = rest.indexOf("@relation");
  if (idx === -1) return undefined;

  const after = rest.slice(idx + "@relation".length);
  const parenStart = after.indexOf("(");
  if (parenStart === -1) {
    return { model: targetModel, fields: [], references: [] };
  }

  let depth = 0;
  let parenEnd = -1;
  for (let i = parenStart; i < after.length; i++) {
    if (after[i] === "(") depth++;
    else if (after[i] === ")") {
      depth--;
      if (depth === 0) {
        parenEnd = i;
        break;
      }
    }
  }
  const inner =
    parenEnd !== -1 ? after.slice(parenStart + 1, parenEnd) : after.slice(parenStart + 1);

  const fieldsMatch = inner.match(/\bfields\s*:\s*\[([^\]]*)\]/);
  const refsMatch = inner.match(/\breferences\s*:\s*\[([^\]]*)\]/);

  return {
    model: targetModel,
    fields: fieldsMatch ? parseIdentList(fieldsMatch[1]) : [],
    references: refsMatch ? parseIdentList(refsMatch[1]) : [],
  };
}

export function parsePrismaSchema(source: string): PrismaSchema {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const models: PrismaModel[] = [];
  const enums: PrismaEnum[] = [];

  let mode: "top" | "model" | "enum" = "top";
  let currentModel: PrismaModel | null = null;
  let currentEnum: PrismaEnum | null = null;

  for (const rawLine of lines) {
    const line = stripLineComment(rawLine).trim();
    if (!line) continue;

    if (mode === "top") {
      const modelMatch = line.match(/^model\s+(\w+)\s*\{/);
      if (modelMatch) {
        mode = "model";
        currentModel = { name: modelMatch[1], fields: [] };
        continue;
      }
      const enumMatch = line.match(/^enum\s+(\w+)\s*\{/);
      if (enumMatch) {
        mode = "enum";
        currentEnum = { name: enumMatch[1], values: [] };
        continue;
      }
      continue;
    }

    if (line.startsWith("}")) {
      if (mode === "model" && currentModel) {
        models.push(currentModel);
        currentModel = null;
      } else if (mode === "enum" && currentEnum) {
        enums.push(currentEnum);
        currentEnum = null;
      }
      mode = "top";
      continue;
    }

    if (mode === "enum" && currentEnum) {
      if (!line.startsWith("@@")) {
        const val = line.split(/\s+/)[0];
        if (val) currentEnum.values.push(val);
      }
      continue;
    }

    if (mode === "model" && currentModel) {
      if (line.startsWith("@@")) {
        const mapMatch = line.match(/^@@map\(\s*"([^"]+)"\s*\)/);
        if (mapMatch) {
          currentModel.table = mapMatch[1];
        }
        continue;
      }

      const fieldMatch = line.match(/^(\w+)\s+(\S+)(.*)$/);
      if (!fieldMatch) continue;
      const [, name, rawType, rest] = fieldMatch;
      const list = rawType.endsWith("[]");
      const optional = rawType.endsWith("?");
      const type = rawType.replace(/(\[\]|\?)$/, "");
      const id = /(?:^|\s)@id(?:\s|$|\()/.test(rest);
      const unique = /(?:^|\s)@unique(?:\s|$|\()/.test(rest);
      const relation = parseRelation(rest, type);

      const field: PrismaField = { name, type, list, optional, id, unique };
      if (relation) field.relation = relation;
      currentModel.fields.push(field);
    }
  }

  return { models, enums };
}
