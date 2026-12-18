#!/usr/bin/env node
/*
  Build loinc_tree_map from loinc_tree_nodes.

  Default env:
    MONGO_URI=mongodb://localhost:27017/
    DB_NAME=search_system_db
    COL_NAME=Loinc_DB.loinc_terms
*/
const { MongoClient } = require('mongodb');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/';
const DB_NAME = process.env.SEARCH_SYSTEM_DB_NAME || 'search_system_db';
const COL_NAME = process.env.COL_NAME || 'Loinc_DB.loinc_terms';
const TREE_COL = process.env.TREE_COL || 'Loinc_DB.loinc_tree_nodes';
const MAP_COL = process.env.MAP_COL || 'Loinc_DB.loinc_tree_map';

function getLoincCode(doc = {}) {
  return String(doc.LOINC_NUM || doc.loinc_num || '').trim();
}

async function main() {
  const client = new MongoClient(MONGO_URI);
  await client.connect();

  try {
    const db = client.db(DB_NAME);
    const treeCol = db.collection(TREE_COL);
    const mapCol = db.collection(MAP_COL);
    const loincCol = db.collection(COL_NAME);

    await mapCol.deleteMany({});
    await mapCol.createIndex({ node_key: 1, loinc_num: 1 }, { unique: true });
    await mapCol.createIndex({ loinc_num: 1 });
    await mapCol.createIndex({ tree_type: 1, node_key: 1 });

    const treeNodes = await treeCol.find(
      {},
      {
        projection: {
          node_key: 1,
          parent_key: 1,
          tree_type: 1,
          code: 1,
          node_type: 1,
        },
      }
    ).toArray();

    const loincCodes = new Set(
      (await loincCol.find({}, { projection: { LOINC_NUM: 1, loinc_num: 1 } }).toArray())
        .map(getLoincCode)
        .filter(Boolean)
    );

    const byKey = new Map(treeNodes.map((n) => [n.node_key, n]));
    const docs = [];
    const seen = new Set();

    function push(nodeKey, loincNum, treeType) {
      if (!nodeKey || !loincNum) return;
      const key = `${treeType}__${nodeKey}__${loincNum}`;
      if (seen.has(key)) return;
      seen.add(key);

      docs.push({
        node_key: nodeKey,
        loinc_num: loincNum,
        tree_type: treeType,
        updated_at: new Date(),
      });
    }

    for (const node of treeNodes) {
      const nodeType = String(node.node_type || '').toLowerCase();
      const code = String(node.code || '').trim();

      if (nodeType !== 'code' && nodeType !== 'term') continue;
      if (!loincCodes.has(code)) continue;

      push(node.node_key, code, node.tree_type);

      let parentKey = node.parent_key;
      while (parentKey) {
        const parent = byKey.get(parentKey);
        if (!parent) break;
        push(parent.node_key, code, parent.tree_type);
        parentKey = parent.parent_key;
      }
    }

    if (docs.length) {
      const batchSize = 5000;
      for (let i = 0; i < docs.length; i += batchSize) {
        await mapCol.insertMany(docs.slice(i, i + batchSize), { ordered: false });
      }
    }

    console.log(`loinc_tree_map import finished: ${docs.length} rows`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});