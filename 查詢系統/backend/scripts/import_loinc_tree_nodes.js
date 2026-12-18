#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { MongoClient } = require('mongodb');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/';
const DB_NAME = process.env.SEARCH_SYSTEM_DB_NAME || 'search_system_db';
const TREE_COL = process.env.TREE_COL || 'Loinc_DB.loinc_tree_nodes';

// 匯入來源：你自己的匯出 CSV
const TREE_NODES_CSV =
  process.env.LOINC_TREE_NODES_CSV ||
  path.resolve(process.cwd(), '../search_system_db.loinc_tree_nodes(1).csv');

const LOINC_TERMS_CSV =
  process.env.LOINC_TERMS_CSV ||
  path.resolve(process.cwd(), '../search_system_db.loinc_terms(1).csv');

const OFFICIAL_TREE_TYPES = new Set([
  'component_by_system',
  'component',
  'class',
  'system',
  'method',
  'document_ontology',
  'panels',
]);

function toBool(v) {
  if (typeof v === 'boolean') return v;
  const s = String(v ?? '').trim().toLowerCase();
  return s === 'true' || s === '1';
}

function toNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function safeText(v) {
  return String(v ?? '').trim();
}

function parseCsvLine(line) {
  const result = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];

    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(field);
      field = '';
    } else {
      field += ch;
    }
  }

  result.push(field);
  return result;
}

async function readCsvRows(filePath, onRow) {
  const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({
    input: stream,
    crlfDelay: Infinity,
  });

  let headers = null;

  for await (const rawLine of rl) {
    const line = rawLine.replace(/^\uFEFF/, '');
    if (!headers) {
      headers = parseCsvLine(line);
      continue;
    }
    if (!line.trim()) continue;

    const values = parseCsvLine(line);
    const row = {};
    headers.forEach((h, i) => {
      row[h] = values[i] ?? '';
    });

    await onRow(row);
  }
}

function pick(row, keys = []) {
  for (const key of keys) {
    const value = safeText(row[key]);
    if (value) return value;
  }
  return '';
}

function normalizeTreeType(v) {
  const raw = safeText(v).toLowerCase();
  if (!raw) return '';
  if (raw === 'document ontology') return 'document_ontology';
  if (raw === 'document-ontology') return 'document_ontology';
  if (raw === 'component by system') return 'component_by_system';
  if (raw === 'component-by-system') return 'component_by_system';
  if (raw === 'panel') return 'panels';
  return raw.replace(/\s+/g, '_');
}

function makeNode({
  treeType,
  nodeKey,
  parentKey = '',
  code = '',
  label = '',
  nodeType = 'loinc_group',
  level = 0,
  sortOrder = 0,
  hasChildren = false,
  childCount = 0,
  codeType = '',
  extra = {},
}) {
  return {
    tree_type: treeType,
    node_key: nodeKey,
    parent_key: parentKey,
    code,
    label,
    display_name: label,
    text: label,
    node_type: nodeType,
    type: nodeType,
    level,
    sort_order: sortOrder,
    sequence: sortOrder,
    has_children: hasChildren,
    child_count: childCount,
    code_type: codeType,
    updated_at: new Date(),
    ...extra,
  };
}

async function importOfficialTree(treeCol, treeType) {
  const docs = [];

  await readCsvRows(TREE_NODES_CSV, async (row) => {
    const rowTreeType = normalizeTreeType(
      pick(row, ['tree_type', 'treeType', 'hierarchy', 'type'])
    );
    if (rowTreeType !== treeType) return;

    const rawNodeKey = pick(row, ['node_key', 'nodeKey', 'node_id', 'nodeId', 'id']);
    if (!rawNodeKey) return;

    const rawParentKey = pick(row, ['parent_key', 'parentKey', 'parent_id', 'parentId']);
    const code = pick(row, ['code', 'loinc_num', 'loincNum']);
    const label =
      pick(row, ['text', 'label', 'display_name', 'displayName']) ||
      code ||
      rawNodeKey;

    const hasChildren = toBool(pick(row, ['has_children', 'hasChildren'])) ||
      toNum(pick(row, ['child_count', 'childCount']), 0) > 0;

    const childCount = toNum(pick(row, ['child_count', 'childCount']), 0);
    const level = toNum(pick(row, ['level']), 0);
    const sortOrder = toNum(pick(row, ['sort_order', 'sequence', 'sortOrder']), 0);
    const codeType = pick(row, ['code_type', 'codeType']);

    const nodeType =
      pick(row, ['node_type', 'nodeType', 'type']) ||
      (level === 0
        ? 'loinc_root'
        : hasChildren
          ? 'loinc_group'
          : 'code');

    docs.push(
      makeNode({
        treeType,
        nodeKey: rawNodeKey,
        parentKey: rawParentKey,
        code,
        label,
        nodeType,
        level,
        sortOrder,
        hasChildren,
        childCount,
        codeType,
        extra: {
          component: pick(row, ['component']),
          property: pick(row, ['property']),
          timing: pick(row, ['timing', 'time_aspct']),
          system: pick(row, ['system']),
          scale: pick(row, ['scale', 'scale_typ']),
          method: pick(row, ['method', 'method_typ']),
          source_file: path.basename(TREE_NODES_CSV),
        },
      })
    );
  });

  await treeCol.deleteMany({ tree_type: treeType });
  if (docs.length) {
    await treeCol.insertMany(docs, { ordered: false });
  }

  return docs.length;
}

async function importSimpleGroupedTree(treeCol, treeType, fieldName, rootLabel) {
  const counts = new Map();

  await readCsvRows(LOINC_TERMS_CSV, async (row) => {
    const value = safeText(row[fieldName]);
    if (!value) return;
    counts.set(value, (counts.get(value) || 0) + 1);
  });

  const sorted = [...counts.entries()].sort((a, b) =>
    a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: 'base' })
  );

  const rootKey = `${treeType}:ROOT`;
  const docs = [
    makeNode({
      treeType,
      nodeKey: rootKey,
      parentKey: '',
      code: rootLabel,
      label: rootLabel,
      nodeType: 'loinc_root',
      level: 0,
      sortOrder: 0,
      hasChildren: true,
      childCount: sorted.length,
      extra: {
        source_file: path.basename(LOINC_TERMS_CSV),
      },
    }),
  ];

  sorted.forEach(([value, count], index) => {
    docs.push(
      makeNode({
        treeType,
        nodeKey: `${treeType}:GROUP:${value}`,
        parentKey: rootKey,
        code: value,
        label: value,
        nodeType: 'loinc_group',
        level: 1,
        sortOrder: index + 1,
        hasChildren: true,
        childCount: count,
        extra: {
          source_file: path.basename(LOINC_TERMS_CSV),
        },
      })
    );
  });

  await treeCol.deleteMany({ tree_type: treeType });
  if (docs.length) {
    await treeCol.insertMany(docs, { ordered: false });
  }

  return docs.length;
}

async function main() {
  const client = new MongoClient(MONGO_URI);

  try {
    await client.connect();
    const db = client.db(DB_NAME);
    const treeCol = db.collection(TREE_COL);

    await treeCol.createIndex({ tree_type: 1, node_key: 1 }, { unique: true });
    await treeCol.createIndex({ tree_type: 1, parent_key: 1, sort_order: 1 });
    await treeCol.createIndex({ tree_type: 1, code: 1 });

    const summary = {};

    // 全部 hierarchy 都直接吃官方 loinc_tree_nodes CSV
    for (const treeType of OFFICIAL_TREE_TYPES) {
      summary[treeType] = await importOfficialTree(treeCol, treeType);
    }

    console.log('loinc_tree_nodes import finished:', summary);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});