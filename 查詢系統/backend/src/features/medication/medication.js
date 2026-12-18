const { getDb } = require("../../config/db");
const { clean, containsRegex, escapeRegex } = require("../../lib/text");
const { findWhoByName, loadWhoIndex, toSearchSource, whoByCodes, whoExtra } = require("./whoAtc");

const RESULT_LIMIT = 80;

function medicationResult(doc, who) {
  const extraWho = whoExtra(who);
  return {
    _id: String(doc._id),
    codeSystem: "MEDICATION",
    code: doc.nhi_code || doc.atc_code || "",
    zh: doc.name_zh || "",
    cn: doc.name_zh || "",
    en: doc.name_en || "",
    extra: {
      nhi_code: doc.nhi_code || "",
      tfda_code: doc.tfda_code || "",
      atc_code: doc.atc_code || "",
      license_no: doc.license_no || "",
      ingredient: doc.ingredient || "",
      manufacturer: doc.manufacturer || "",
      vendor: doc.vendor || "",
      dosage_form: doc.dosage_form || "",
      strength: doc.strength || "",
      route: doc.route || extraWho.who_route,
      indication: doc.indication || "",
      price: doc.price || "",
      unit: doc.unit || "",
      effective_date: doc.effective_date || "",
      expiry_date: doc.expiry_date || "",
      spec_quantity: doc.spec_quantity || "",
      compound_type: doc.compound_type || "",
      drug_category: doc.drug_category || "",
      category_group: doc.category_group || "",
      reimbursement_section: doc.reimbursement_section || "",
      ...extraWho,
      node_type: "code",
      nodeType: "code",
      has_children: false,
    },
  };
}

function whoResult(node) {
  return {
    _id: `who_${node.code}`,
    codeSystem: "MEDICATION",
    code: node.code,
    zh: node.name,
    cn: "",
    en: node.name,
    type: "atc_term",
    extra: {
      atc_code: node.code,
      ingredient: node.name,
      route: whoExtra(node).who_route,
      node_key: node.code,
      node_type: "atc_term",
      nodeType: "atc_term",
      type: "atc_term",
      level: node.level,
      parent: node.parent,
      has_children: false,
      ...whoExtra(node),
    },
  };
}

function whoChildResult(node, index) {
  const sourceNode = toSearchSource(node, index.children);
  const hasChildren = sourceNode.hasChildren;
  return {
    _id: `who_${node.code}`,
    codeSystem: "MEDICATION",
    code: node.code,
    zh: node.name,
    cn: "",
    en: node.name,
    type: hasChildren ? "atc_group" : "atc_term",
    extra: {
      atc_code: node.code,
      node_key: node.code,
      node_type: sourceNode.nodeType,
      nodeType: sourceNode.nodeType,
      type: sourceNode.nodeType,
      level: node.level,
      parent: node.parent,
      has_children: hasChildren,
      child_count: sourceNode.children.length,
      sourceNode,
      ...whoExtra(node),
    },
  };
}

async function attachReferences(results) {
  const codes = [...new Set(results.map((item) => item?.extra?.atc_code).filter(Boolean))];
  if (!codes.length) return results;

  const db = getDb();
  const maps = await db.collection("Medication_DB.rxnorm_atc_map")
    .find({ atc_code: { $in: codes }, status: "matched", rxcui: { $ne: null } })
    .toArray();
  const rxcuis = [...new Set(maps.map((row) => String(row.rxcui)))];
  const labels = rxcuis.length
    ? await db.collection("Medication_DB.dailymed_spl").find({ rxcui: { $in: rxcuis } }).toArray()
    : [];
  const labelByRxcui = new Map(labels.map((row) => [String(row.rxcui), row]));
  const byAtc = new Map();

  for (const row of maps) {
    const label = labelByRxcui.get(String(row.rxcui));
    const list = byAtc.get(row.atc_code) || [];
    list.push({
      rxcui: String(row.rxcui),
      name: row.rxnorm_name || "",
      tty: row.tty || "",
      total_labels: Number(label?.total_labels || 0),
      search_url: label?.search_url || "",
      samples: Array.isArray(label?.samples) ? label.samples.slice(0, 5) : [],
    });
    byAtc.set(row.atc_code, list);
  }

  for (const item of results) {
    const refs = byAtc.get(item?.extra?.atc_code) || [];
    if (refs.length && item.extra) item.extra.rxnorm = refs;
  }
  return results;
}

const CLINICAL_TTY = new Set(["SCD", "SBD", "GPCK", "BPCK"]);
const LICENSE_STATUS_LABEL = {
  active: "有效",
  cancelled: "已註銷",
  revoked: "已廢止",
  expired: "已過期",
  no_license: "無許可證",
};
const NHI_STATUS_LABEL = {
  paid: "健保給付中",
  not_paid: "健保未給付",
  not_listed: "未列健保",
};
const DICTIONARY_FIELDS = {
  license_status: 1,
  nhi_status: 1,
  cancel_status: 1,
  dosage_usage: 1,
  leaflet_url: 1,
  box_image_url: 1,
  appearance: 1,
  appearance_image_url: 1,
  license_no: 1,
  nhi_code: 1,
};

function dictionaryNote(row) {
  if (!row) return null;
  return {
    license_status: LICENSE_STATUS_LABEL[row.license_status] || row.cancel_status || "",
    nhi_status: NHI_STATUS_LABEL[row.nhi_status] || "",
    dosage_usage: row.dosage_usage || "",
    leaflet_url: row.leaflet_url || "",
    box_image_url: row.box_image_url || "",
    appearance: row.appearance || "",
    appearance_image_url: row.appearance_image_url || "",
  };
}

async function attachDictionary(results) {
  const licenses = [...new Set(results.map((item) => item?.extra?.license_no).filter(Boolean))];
  const nhiCodes = [...new Set(results.map((item) => item?.extra?.nhi_code).filter(Boolean))];
  if (!licenses.length && !nhiCodes.length) return results;

  const clauses = [];
  if (licenses.length) clauses.push({ license_no: { $in: licenses } });
  if (nhiCodes.length) clauses.push({ nhi_code: { $in: nhiCodes } });
  const rows = await getDb().collection("Medication_DB.medication_dictionary")
    .find({ $or: clauses }, { projection: DICTIONARY_FIELDS })
    .toArray();
  const byNhi = new Map();
  const byLicense = new Map();
  for (const row of rows) {
    if (row.nhi_code && !byNhi.has(row.nhi_code)) byNhi.set(row.nhi_code, row);
    if (row.license_no && !byLicense.has(row.license_no)) byLicense.set(row.license_no, row);
  }

  for (const item of results) {
    if (!item.extra) continue;
    const row = byNhi.get(item.extra.nhi_code) || byLicense.get(item.extra.license_no);
    const note = dictionaryNote(row);
    if (note) item.extra.dictionary = note;
  }
  return results;
}

async function attachClinical(results) {
  const ids = results.map((item) => item?._id).filter((id) => /^[a-f0-9]{24}$/i.test(id));
  if (!ids.length) return results;
  const rows = await getDb().collection("Medication_DB.rxnorm_clinical")
    .find({ _id: { $in: ids } })
    .toArray();
  const byId = new Map(rows.map((row) => [String(row._id), row]));
  for (const item of results) {
    const row = byId.get(item?._id);
    if (!row || !item.extra || !CLINICAL_TTY.has(row.tty) || !row.clinical_rxcui) continue;
    item.extra.clinical = {
      rxcui: String(row.clinical_rxcui),
      name: row.clinical_name || "",
      tty: row.tty,
      hl7_form_code: row.hl7_form_code || "",
      hl7_form_display: row.hl7_form_display || "",
    };
  }
  return results;
}

async function withWho(docs) {
  const codes = docs.map((doc) => doc.atc_code).filter(Boolean);
  const whoMap = await whoByCodes(codes);
  const results = await attachReferences(docs.map((doc) => medicationResult(doc, whoMap.get(doc.atc_code))));
  await attachClinical(results);
  return attachDictionary(results);
}

async function searchMedication(body) {
  const field = String(body.field || "all");
  const keyword = clean(body.keyword);
  const nodeCode = clean(body.nodeCode) || keyword;
  const meds = getDb().collection("Medication_DB.medication_item");
  if (field === "same_atc") {
    const code = keyword.toUpperCase();
    if (!/^[A-Z]\d{2}[A-Z]{2}\d{2}$/.test(code)) return [];
    const exclude = clean(body.exclude);
    const filter = { atc_code: code };
    if (exclude) filter.nhi_code = { $ne: exclude };
    const peers = await meds.find(filter)
      .project({ nhi_code: 1, name_zh: 1, name_en: 1, dosage_form: 1, atc_code: 1 })
      .limit(8)
      .toArray();
    return peers.map((doc) => ({
      code: doc.nhi_code || "",
      zh: doc.name_zh || "",
      en: doc.name_en || "",
      extra: {
        nhi_code: doc.nhi_code || "",
        atc_code: doc.atc_code || "",
        dosage_form: doc.dosage_form || "",
      },
    }));
  }

  const index = await loadWhoIndex();

  if (field === "tree_children" || field === "node_self") {
    const node = index.byCode.get(nodeCode);
    const children = index.children.get(nodeCode) || [];
    if (children.length > 0) {
      return children.map((child) => whoChildResult(child, index));
    }
    const drugs = await meds.find({ atc_code: nodeCode }).limit(RESULT_LIMIT).toArray();
    if (drugs.length > 0) return withWho(drugs);
    if (node) return attachReferences([whoResult(node)]);
    const prefixed = await meds
      .find({ atc_code: new RegExp(`^${escapeRegex(nodeCode)}`) })
      .limit(RESULT_LIMIT)
      .toArray();
    return withWho(prefixed);
  }

  if (!keyword) return [];
  const rx = containsRegex(keyword);
  const whoMatches = keyword.length >= 2 ? await findWhoByName(rx, 30, keyword) : [];
  const whoCodes = whoMatches.map((node) => node.code);

  let filter;
  if (field === "nhi_code") filter = { nhi_code: rx };
  else if (field === "atc_code") filter = { atc_code: rx };
  else if (field === "medication_name") filter = { $or: [{ name_zh: rx }, { name_en: rx }] };
  else if (field === "vendor_manufacturer") filter = { $or: [{ vendor: rx }, { manufacturer: rx }] };
  else if (field === "ingredient") {
    filter = whoCodes.length
      ? { $or: [{ ingredient: rx }, { atc_code: { $in: whoCodes } }] }
      : { ingredient: rx };
  } else if (field === "code") {
    filter = { $or: [{ nhi_code: rx }, { atc_code: rx }, { license_no: rx }, { tfda_code: rx }] };
  } else {
    const clauses = [
      { name_zh: rx },
      { name_en: rx },
      { ingredient: rx },
      { nhi_code: rx },
      { atc_code: rx },
      { vendor: rx },
      { manufacturer: rx },
      { license_no: rx },
    ];
    if (whoCodes.length) clauses.push({ atc_code: { $in: whoCodes } });
    filter = { $or: clauses };
  }

  const nameCodes = whoMatches.filter((node) => rx.test(node.name)).map((node) => node.code);
  let docs = [];
  if ((field === "all" || field === "ingredient" || field === "atc_code") && nameCodes.length) {
    for (const code of nameCodes) {
      if (docs.length >= RESULT_LIMIT) break;
      const batch = await meds.find({ atc_code: code }).limit(RESULT_LIMIT - docs.length).toArray();
      docs.push(...batch);
    }
  }
  if (docs.length < RESULT_LIMIT) {
    const more = await meds.find(filter).limit(RESULT_LIMIT).toArray();
    const seen = new Set(docs.map((doc) => String(doc._id)));
    for (const doc of more) {
      if (seen.has(String(doc._id))) continue;
      docs.push(doc);
      if (docs.length >= RESULT_LIMIT) break;
    }
  }
  if (docs.length > 0) return withWho(docs);
  if (field === "all" || field === "ingredient" || field === "atc_code") {
    return attachReferences(whoMatches.map((node) => whoResult(node)));
  }
  return [];
}

module.exports = { searchMedication };
