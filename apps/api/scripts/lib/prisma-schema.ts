/**
 * A small reader for prisma/schema.prisma, covering exactly the Prisma features this project uses.
 * It exists because the migration SQL and the ER diagram are generated from the schema file, and the Prisma
 * schema engine could not be downloaded in the sandbox where the project was first built.
 * Anything it does not understand throws, so it can never silently produce wrong SQL.
 */

export interface RelationInfo {
  name: string | null;
  fields: string[];
  references: string[];
  onDelete: string | null;
}

export interface Field {
  name: string;
  type: string;
  isList: boolean;
  isOptional: boolean;
  attrs: string[];
  doc: string[];
  /** Column name in the database (after @map). */
  column: string;
  isId: boolean;
  isUnique: boolean;
  nativeType: { name: string; args: string[] } | null;
  defaultRaw: string | null;
  isUpdatedAt: boolean;
  relation: RelationInfo | null;
}

export interface IndexInfo {
  columns: { field: string; sort?: 'Asc' | 'Desc' }[];
}

export interface Model {
  name: string;
  table: string;
  fields: Field[];
  doc: string[];
  compositeId: string[] | null;
  uniques: string[][];
  indexes: IndexInfo[];
}

export interface Enum {
  name: string;
  values: string[];
}

export interface ParsedSchema {
  models: Model[];
  enums: Enum[];
}

/** Split `a, b(c, d), e` on top-level commas. */
function splitTopLevel(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = false;
  let cur = '';
  for (const ch of text) {
    if (ch === '"') quote = !quote;
    if (!quote) {
      if (ch === '(' || ch === '[') depth++;
      if (ch === ')' || ch === ']') depth--;
      if (ch === ',' && depth === 0) {
        out.push(cur.trim());
        cur = '';
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Break `@id @default(uuid(7)) @db.Uuid` into individual attribute strings. */
function splitAttributes(text: string): string[] {
  const attrs: string[] = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] === '@') {
      let j = i + 1;
      while (j < text.length && /[\w.@]/.test(text[j]!)) j++;
      if (text[j] === '(') {
        let depth = 0;
        let quote = false;
        for (; j < text.length; j++) {
          const ch = text[j]!;
          if (ch === '"') quote = !quote;
          if (quote) continue;
          if (ch === '(') depth++;
          if (ch === ')') {
            depth--;
            if (depth === 0) {
              j++;
              break;
            }
          }
        }
      }
      attrs.push(text.slice(i, j).trim());
      i = j;
    } else {
      i++;
    }
  }
  return attrs;
}

function attrArgs(attr: string): string {
  const open = attr.indexOf('(');
  return open === -1 ? '' : attr.slice(open + 1, attr.lastIndexOf(')'));
}

function unquote(s: string): string {
  const t = s.trim();
  return t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t;
}

function listArg(s: string): string[] {
  const t = s.trim();
  if (!t.startsWith('[')) throw new Error(`Expected a list, got: ${s}`);
  return splitTopLevel(t.slice(1, -1));
}

function parseRelation(attr: string): RelationInfo {
  const parts = splitTopLevel(attrArgs(attr));
  const info: RelationInfo = { name: null, fields: [], references: [], onDelete: null };
  for (const part of parts) {
    if (part.startsWith('"')) info.name = unquote(part);
    else if (part.startsWith('fields:')) info.fields = listArg(part.slice('fields:'.length));
    else if (part.startsWith('references:')) info.references = listArg(part.slice('references:'.length));
    else if (part.startsWith('onDelete:')) info.onDelete = part.slice('onDelete:'.length).trim();
    else if (part.startsWith('name:')) info.name = unquote(part.slice('name:'.length));
    else throw new Error(`Unsupported @relation argument: ${part}`);
  }
  return info;
}

export function parseSchema(source: string): ParsedSchema {
  const lines = source.split('\n');
  const models: Model[] = [];
  const enums: Enum[] = [];
  let doc: string[] = [];
  let current: { kind: 'model' | 'enum'; name: string; body: string[]; doc: string[] } | null = null;

  for (const raw of lines) {
    const line = raw.trim();
    if (!current) {
      if (line.startsWith('///')) doc.push(line.replace(/^\/\/\/\s?/, ''));
      else {
        const m = /^(model|enum)\s+(\w+)\s*\{$/.exec(line);
        if (m) {
          current = { kind: m[1] as 'model' | 'enum', name: m[2]!, body: [], doc };
          doc = [];
        } else if (line && !line.startsWith('//')) doc = [];
      }
      continue;
    }
    if (line === '}') {
      if (current.kind === 'enum') {
        enums.push({ name: current.name, values: current.body.filter((l) => l && !l.startsWith('//')) });
      } else {
        models.push(buildModel(current.name, current.body, current.doc));
      }
      current = null;
      continue;
    }
    current.body.push(line);
  }

  const modelNames = new Set(models.map((m) => m.name));
  // Resolve relation scalar fields after we know every model name.
  for (const model of models) {
    for (const f of model.fields) {
      if (modelNames.has(f.type) && f.relation === null) f.relation = { name: null, fields: [], references: [], onDelete: null };
    }
  }
  return { models, enums };
}

function buildModel(name: string, body: string[], modelDoc: string[]): Model {
  const fields: Field[] = [];
  const uniques: string[][] = [];
  const indexes: IndexInfo[] = [];
  let table = name;
  let compositeId: string[] | null = null;
  let fieldDoc: string[] = [];

  for (const line of body) {
    if (!line) continue;
    if (line.startsWith('///')) {
      fieldDoc.push(line.replace(/^\/\/\/\s?/, ''));
      continue;
    }
    if (line.startsWith('//')) continue;
    if (line.startsWith('@@')) {
      const attr = splitAttributes(line)[0]!;
      const args = attrArgs(attr);
      if (attr.startsWith('@@map')) table = unquote(args);
      else if (attr.startsWith('@@unique')) uniques.push(listArg(splitTopLevel(args)[0]!));
      else if (attr.startsWith('@@id')) compositeId = listArg(splitTopLevel(args)[0]!);
      else if (attr.startsWith('@@index')) {
        const cols = listArg(splitTopLevel(args)[0]!).map((c) => {
          const m = /^(\w+)(?:\(sort:\s*(Asc|Desc)\))?$/.exec(c.trim());
          if (!m) throw new Error(`Unsupported @@index column: ${c}`);
          return { field: m[1]!, sort: m[2] as 'Asc' | 'Desc' | undefined };
        });
        indexes.push({ columns: cols });
      } else throw new Error(`Unsupported block attribute on ${name}: ${line}`);
      fieldDoc = [];
      continue;
    }
    const m = /^(\w+)\s+(\w+)(\[\])?(\?)?\s*(.*)$/.exec(line);
    if (!m) throw new Error(`Cannot parse field line in ${name}: ${line}`);
    const [, fname, ftype, list, optional, rest] = m as unknown as [string, string, string, string | undefined, string | undefined, string];
    const attrs = splitAttributes(rest);
    let column = fname;
    let nativeType: Field['nativeType'] = null;
    let defaultRaw: string | null = null;
    let relation: RelationInfo | null = null;
    let isId = false;
    let isUnique = false;
    let isUpdatedAt = false;
    for (const attr of attrs) {
      if (attr.startsWith('@map(')) column = unquote(attrArgs(attr));
      else if (attr === '@id') isId = true;
      else if (attr === '@unique') isUnique = true;
      else if (attr === '@updatedAt') isUpdatedAt = true;
      else if (attr.startsWith('@default(')) defaultRaw = attrArgs(attr);
      else if (attr.startsWith('@db.')) {
        const open = attr.indexOf('(');
        nativeType = {
          name: attr.slice(4, open === -1 ? undefined : open),
          args: open === -1 ? [] : splitTopLevel(attrArgs(attr)),
        };
      } else if (attr.startsWith('@relation')) relation = parseRelation(attr);
      else throw new Error(`Unsupported field attribute on ${name}.${fname}: ${attr}`);
    }
    fields.push({
      name: fname,
      type: ftype,
      isList: Boolean(list),
      isOptional: Boolean(optional),
      attrs,
      doc: fieldDoc,
      column,
      isId,
      isUnique,
      nativeType,
      defaultRaw,
      isUpdatedAt,
      relation,
    });
    fieldDoc = [];
  }
  return { name, table, fields, doc: modelDoc, compositeId, uniques, indexes };
}

export const SCALARS = new Set(['String', 'Int', 'Boolean', 'DateTime', 'Decimal', 'Json']);

export function isRelationField(f: Field, schema: ParsedSchema): boolean {
  return schema.models.some((m) => m.name === f.type);
}
