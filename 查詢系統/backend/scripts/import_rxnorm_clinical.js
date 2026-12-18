/**
 * 把「成分＋含量＋劑型」的 RxNorm 臨床藥品代碼補進 search_system_db。
 *
 * 既有的 Medication_DB.rxnorm_atc_map 只有成分（TTY = IN）。
 * TW Core 的 RxNorm 欄位要 SCD、SBD、GPCK、BPCK。
 * 這裡用成分的 RxNorm 名稱，加上健保藥自己的含量與劑型，
 * 向 RxNav 查精確名稱。查到臨床藥品才寫入。
 *
 * 另外把台灣劑型對到 HL7 OrderableDrugForm，寫進 Medication_DB.dose_form_map。
 * 對不上的劑型也留一列，hl7_code 空白。
 *
 * 用法（在 backend 資料夾）：
 *   node scripts/import_rxnorm_clinical.js --dry
 *   node scripts/import_rxnorm_clinical.js --limit 30
 *   node scripts/import_rxnorm_clinical.js
 *   node scripts/import_rxnorm_clinical.js --refresh
 *
 * 中斷後重跑會沿用已經查過的藥名。複方、沒有含量、沒有劑型對照的藥不打 API。
 * SNOMED CT 不在這支程式裡。台灣使用要先登記 Affiliate 授權。
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
const { MongoClient } = require("mongodb");

const MONGO_URI = process.env.MONGO_URI;
const DB_NAME = process.env.SEARCH_SYSTEM_DB_NAME || "search_system_db";
const RXNAV = "https://rxnav.nlm.nih.gov/REST";
const DELAY_MS = 125;
const CLINICAL_TTY = new Set(["SCD", "SBD", "GPCK", "BPCK"]);
const HL7_SYSTEM = "http://terminology.hl7.org/CodeSystem/v3-orderableDrugForm";

const COL = {
  MEDICATION: "Medication_DB.medication_item",
  RXNORM_ATC_MAP: "Medication_DB.rxnorm_atc_map",
  CLINICAL: "Medication_DB.rxnorm_clinical",
  DOSE_FORM: "Medication_DB.dose_form_map",
  CACHE: "Medication_DB.rxnorm_name_cache",
  IMPORT_LOGS: "System_DB.import_logs",
};

const ER_TABLET = [
  "Extended Release Oral Tablet",
  "8 HR Extended Release Oral Tablet",
  "12 HR Extended Release Oral Tablet",
  "24 HR Extended Release Oral Tablet",
];
const ER_CAPSULE = [
  "Extended Release Oral Capsule",
  "12 HR Extended Release Oral Capsule",
  "24 HR Extended Release Oral Capsule",
];

function form(phrases, code, display) {
  return { phrases, hl7_code: code, hl7_display: display };
}

const FORM_MAP = {
  錠劑: form(["Oral Tablet"], "ORTAB", "Oral Tablet"),
  膜衣錠: form(["Oral Tablet"], "ORTAB", "Oral Tablet"),
  糖衣錠: form(["Oral Tablet"], "ORTAB", "Oral Tablet"),
  著衣錠: form(["Oral Tablet"], "ORTAB", "Oral Tablet"),
  多層錠: form(["Oral Tablet"], "ORTAB", "Oral Tablet"),
  丸劑: form(["Oral Tablet"], "ORTAB", "Oral Tablet"),
  持續性藥效錠: form(ER_TABLET, "ERTAB", "Extended Release Tablet"),
  持續性釋放錠: form(ER_TABLET, "ERTAB", "Extended Release Tablet"),
  持續性藥效膜衣錠: form(ER_TABLET, "ERTAB", "Extended Release Tablet"),
  持續性膜衣錠: form(ER_TABLET, "ERTAB", "Extended Release Tablet"),
  持續釋放膜衣錠: form(ER_TABLET, "ERTAB", "Extended Release Tablet"),
  持續性釋放膜衣錠: form(ER_TABLET, "ERTAB", "Extended Release Tablet"),
  緩釋錠: form(ER_TABLET, "ERTAB", "Extended Release Tablet"),
  緩釋膜衣錠: form(ER_TABLET, "ERTAB", "Extended Release Tablet"),
  長效錠: form(ER_TABLET, "ERTAB", "Extended Release Tablet"),
  長效膜衣錠: form(ER_TABLET, "ERTAB", "Extended Release Tablet"),
  持續性糖衣錠: form(ER_TABLET, "ERTAB", "Extended Release Tablet"),
  腸溶錠: form(["Delayed Release Oral Tablet"], "DRTAB", "Delayed Release Tablet"),
  腸溶膜衣錠: form(["Delayed Release Oral Tablet"], "ECTAB", "Enteric Coated Tablet"),
  腸溶糖衣錠: form(["Delayed Release Oral Tablet"], "ECTAB", "Enteric Coated Tablet"),
  咀嚼錠: form(["Chewable Tablet"], "CHEWTAB", "Chewable Tablet"),
  口溶錠: form(["Disintegrating Oral Tablet"], "DISINTAB", "Disintegrating Tablet"),
  口腔崩散錠: form(["Disintegrating Oral Tablet"], "DISINTAB", "Disintegrating Tablet"),
  可溶錠: form(["Disintegrating Oral Tablet"], "DISINTAB", "Disintegrating Tablet"),
  凍晶口溶錠: form(["Disintegrating Oral Tablet"], "DISINTAB", "Disintegrating Tablet"),
  舌下錠: form(["Sublingual Tablet"], "SLTAB", "Sublingual Tablet"),
  口頰溶片: form(["Buccal Tablet"], "BUCTAB", "Buccal Tablet"),
  口頰錠: form(["Buccal Tablet"], "BUCTAB", "Buccal Tablet"),
  陰道錠: form(["Vaginal Tablet"], "VAGTAB", "Vaginal Tablet"),
  膠囊劑: form(["Oral Capsule"], "ORCAP", "Oral Capsule"),
  軟膠囊劑: form(["Oral Capsule"], "ORCAP", "Oral Capsule"),
  微粒膠囊: form(["Oral Capsule"], "ORCAP", "Oral Capsule"),
  硬空膠囊劑: form(["Oral Capsule"], "ORCAP", "Oral Capsule"),
  持續性藥效膠囊劑: form(ER_CAPSULE, "ERCAP", "Extended Release Capsule"),
  持續性釋放膠囊: form(ER_CAPSULE, "ERCAP", "Extended Release Capsule"),
  緩釋膠囊: form(ER_CAPSULE, "ERCAP", "Extended Release Capsule"),
  緩釋微粒膠囊: form(ER_CAPSULE, "ERCAP", "Extended Release Capsule"),
  腸溶膠囊劑: form(["Delayed Release Oral Capsule"], "ENTCAP", "Enteric Coated Capsule"),
  腸溶微粒膠囊劑: form(["Delayed Release Oral Capsule"], "ENTCAP", "Enteric Coated Capsule"),
  腸溶軟膠囊劑: form(["Delayed Release Oral Capsule"], "ENTCAP", "Enteric Coated Capsule"),
  吸入用膠囊劑: form(["Inhalation Powder"], "", ""),
  注射劑: form(["Injection"], "", ""),
  注射液劑: form(["Injection"], "", ""),
  注射液: form(["Injection"], "", ""),
  乾粉注射劑: form(["Injection"], "", ""),
  凍晶注射劑: form(["Injection"], "", ""),
  凍晶乾燥注射劑: form(["Injection"], "", ""),
  凍晶乾粉注射劑: form(["Injection"], "", ""),
  預充填式注射劑: form(["Injection"], "", ""),
  皮下注射劑: form(["Injection"], "", ""),
  注射用凍晶粉末: form(["Injection"], "", ""),
  滅菌懸液注射劑: form(["Injectable Suspension"], "", ""),
  滅菌乾粉懸液注射劑: form(["Injectable Suspension"], "", ""),
  懸浮注射劑: form(["Injectable Suspension"], "", ""),
  注射用懸液劑: form(["Injectable Suspension"], "", ""),
  靜脈點滴注射劑: form(["Injection"], "IVSOL", "Intravenous Solution"),
  靜脈輸注液: form(["Injection"], "IVSOL", "Intravenous Solution"),
  輸注液: form(["Injection"], "IVSOL", "Intravenous Solution"),
  乳膏劑: form(["Topical Cream"], "TOPCRM", "Topical Cream"),
  霜劑: form(["Topical Cream"], "TOPCRM", "Topical Cream"),
  軟膏劑: form(["Topical Ointment"], "TOPOINT", "Topical Ointment"),
  口內膏: form(["Topical Ointment"], "TOPOINT", "Topical Ointment"),
  外用凝膠劑: form(["Topical Gel"], "TOPGEL", "Topical Gel"),
  凍膠: form(["Topical Gel"], "TOPGEL", "Topical Gel"),
  點眼液劑: form(["Ophthalmic Solution"], "OPDROP", "Ophthalmic Drops"),
  眼用液劑: form(["Ophthalmic Solution"], "OPDROP", "Ophthalmic Drops"),
  無菌眼用液劑: form(["Ophthalmic Solution"], "OPDROP", "Ophthalmic Drops"),
  點眼膏劑: form(["Ophthalmic Ointment"], "OPOINT", "Ophthalmic Ointment"),
  眼用軟膏劑: form(["Ophthalmic Ointment"], "OPOINT", "Ophthalmic Ointment"),
  眼用凝膠劑: form(["Ophthalmic Gel"], "OPGEL", "Ophthalmic Gel"),
  點眼懸液劑: form(["Ophthalmic Suspension"], "OPSUSP", "Ophthalmic Suspension"),
  眼用懸浮液: form(["Ophthalmic Suspension"], "OPSUSP", "Ophthalmic Suspension"),
  栓劑: form(["Rectal Suppository"], "RECSUPP", "Rectal Suppository"),
  陰道栓劑: form(["Vaginal Suppository"], "VAGSUPP", "Vaginal Suppository"),
  內服液劑: form(["Oral Solution"], "ORALSOL", "Oral Solution"),
  口服液劑: form(["Oral Solution"], "ORALSOL", "Oral Solution"),
  液劑: form(["Oral Solution"], "ORALSOL", "Oral Solution"),
  溶液劑: form(["Oral Solution"], "ORALSOL", "Oral Solution"),
  糖漿劑: form(["Oral Solution"], "SYRUP", "Syrup"),
  酏劑: form(["Oral Solution"], "ORALSOL", "Oral Solution"),
  懸液劑: form(["Oral Suspension"], "ORSUSP", "Oral Suspension"),
  口服懸液劑: form(["Oral Suspension"], "ORSUSP", "Oral Suspension"),
  懸浮液: form(["Oral Suspension"], "ORSUSP", "Oral Suspension"),
  懸浮劑: form(["Oral Suspension"], "ORSUSP", "Oral Suspension"),
  散劑: form(["Oral Powder"], "POWD", "Powder"),
  粉劑: form(["Oral Powder"], "POWD", "Powder"),
  外用液劑: form(["Topical Solution"], "TOPSOL", "Topical Solution"),
  外用粉劑: form(["Topical Powder"], "TOPPWD", "Topical Powder"),
  鼻用噴液劑: form(["Nasal Spray"], "NASSPRY", "Nasal Spray"),
  點鼻液劑: form(["Nasal Spray"], "NASSPRY", "Nasal Spray"),
  鼻用氣化噴霧劑: form(["Nasal Spray"], "NASSPRY", "Nasal Spray"),
  鼻用懸液劑: form(["Nasal Spray"], "NASSPRY", "Nasal Spray"),
  穿皮貼片劑: form(["Transdermal System"], "TPATCH", "Transdermal Patch"),
  貼片劑: form(["Transdermal System"], "TPATCH", "Transdermal Patch"),
  藥膠布: form(["Transdermal System"], "TPATCH", "Transdermal Patch"),
  水性藥膠布: form(["Transdermal System"], "TPATCH", "Transdermal Patch"),
  陰道用乳膏劑: form(["Vaginal Cream"], "VAGCRM", "Vaginal Cream"),
  陰道用凝膠劑: form(["Vaginal Gel"], "VAGGEL", "Vaginal Gel"),
  陰道用軟膠囊劑: form(["Vaginal Capsule"], "", ""),
  點耳液劑: form(["Otic Solution"], "", ""),
  腹膜透析用液劑: form([], "IPSOL", "Intraperitoneal Solution"),
  透析用液劑: form([], "IPSOL", "Intraperitoneal Solution"),
};

function parseArgs(argv) {
  const args = { limit: 0, refresh: false, dry: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--limit") args.limit = Number(argv[++i] || 0);
    else if (token === "--refresh") args.refresh = true;
    else if (token === "--dry") args.dry = true;
  }
  return args;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(url, tries = 4) {
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (res.status === 404) return null;
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } catch (err) {
      if (attempt === tries) throw new Error(`${url} 失敗：${err.message}`);
      await sleep(1000 * attempt * attempt);
    }
  }
  return null;
}

function trimNum(value) {
  const number = Math.round(Number(value) * 10000) / 10000;
  return Number.isFinite(number) ? String(number) : "";
}

function normUnit(unit) {
  const text = String(unit || "").toUpperCase();
  if (text === "UG") return "MCG";
  if (text === "GM") return "G";
  if (text === "MG/GM" || text === "MG/G") return "MG/G";
  return text;
}

function amounts(text) {
  const source = String(text || "").toUpperCase().replace(/，/g, " ").replace(/／/g, "/");
  const pattern = /(\d+(?:\.\d+)?)\s*(MG\/ML|MCG\/ML|MG\/GM|MG\/G|IU\/ML|UNT\/ML|MEQ\/ML|MCG\/HR|MG\/HR|MG|MCG|UG|GM|G|ML|IU|UNT|MEQ|%)/g;
  const found = [];
  let match = pattern.exec(source);
  while (match) {
    found.push({ amount: trimNum(match[1]), unit: normUnit(match[2]) });
    match = pattern.exec(source);
  }
  return found.filter((item) => item.amount);
}

function strengthPhrases(amount, unit) {
  const phrases = [`${amount} ${unit}`];
  if (unit === "MG/ML") phrases.push(`${trimNum(Number(amount) * 5)} MG/5 ML`);
  if (unit === "G") phrases.push(`${trimNum(Number(amount) * 1000)} MG`);
  if (unit === "MCG") phrases.push(`${trimNum(Number(amount) / 1000)} MG`);
  return [...new Set(phrases)];
}

function classify(doc, ingredientByAtc) {
  const dosageForm = String(doc.dosage_form || "").trim();
  const mapped = FORM_MAP[dosageForm] || null;
  const ingredient = ingredientByAtc.get(String(doc.atc_code || "").trim().toUpperCase());
  const fromIngredient = amounts(doc.ingredient);
  const fromStrength = amounts(doc.strength);
  const chosen = fromIngredient.length ? fromIngredient : fromStrength;
  const base = {
    medication_id: String(doc._id),
    nhi_code: doc.nhi_code || "",
    license_no: doc.license_no || "",
    atc_code: doc.atc_code || "",
    dosage_form: dosageForm,
    hl7_system: HL7_SYSTEM,
    hl7_form_code: mapped ? mapped.hl7_code : "",
    hl7_form_display: mapped ? mapped.hl7_display : "",
    ingredient_rxcui: ingredient ? ingredient.rxcui : "",
    ingredient_name: ingredient ? ingredient.rxnorm_name : "",
  };

  if (!ingredient) return { ...base, status: "no_ingredient" };
  if (!mapped || !mapped.phrases.length) return { ...base, status: "no_form" };
  if (chosen.length === 0) return { ...base, status: "no_strength" };
  if (chosen.length > 1) return { ...base, status: "combination" };
  return {
    ...base,
    status: "pending",
    amount: chosen[0].amount,
    unit: chosen[0].unit,
    phrases: mapped.phrases,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  const db = client.db(DB_NAME);
  const meds = await db.collection(COL.MEDICATION).find({}, {
    projection: {
      nhi_code: 1, license_no: 1, atc_code: 1, dosage_form: 1, ingredient: 1, strength: 1,
    },
  }).toArray();
  const ingredientRows = await db.collection(COL.RXNORM_ATC_MAP)
    .find({ status: "matched", rxcui: { $ne: null } }).toArray();
  const ingredientByAtc = new Map(ingredientRows.map((row) => [row.atc_code, row]));
  const classified = meds.map((doc) => classify(doc, ingredientByAtc));
  const pending = classified.filter((row) => row.status === "pending");
  const groups = new Map();
  for (const row of pending) {
    const key = [row.ingredient_name, row.amount, row.unit, row.dosage_form].join("|");
    if (!groups.has(key)) groups.set(key, row);
  }

  const counts = {};
  for (const row of classified) counts[row.status] = (counts[row.status] || 0) + 1;
  console.log(`[drugs] ${meds.length}`);
  console.log(`[groups] ${groups.size} 組要查 RxNorm`);
  console.log("[status]", counts);

  const formCounts = new Map();
  for (const doc of meds) {
    const name = String(doc.dosage_form || "").trim();
    formCounts.set(name, (formCounts.get(name) || 0) + 1);
  }
  const formDocs = [...formCounts.entries()].map(([name, count]) => {
    const mapped = FORM_MAP[name];
    return {
      _id: name || "(空白)",
      dosage_form: name,
      drug_count: count,
      rxnorm_phrases: mapped ? mapped.phrases : [],
      hl7_system: mapped && mapped.hl7_code ? HL7_SYSTEM : "",
      hl7_code: mapped ? mapped.hl7_code : "",
      hl7_display: mapped ? mapped.hl7_display : "",
    };
  });

  if (args.dry) {
    await client.close();
    return;
  }

  await db.collection(COL.DOSE_FORM).deleteMany({});
  if (formDocs.length) await db.collection(COL.DOSE_FORM).insertMany(formDocs);

  const cache = new Map();
  if (!args.refresh) {
    const saved = await db.collection(COL.CACHE).find({}).toArray();
    saved.forEach((row) => cache.set(row._id, row));
  }

  async function lookup(query) {
    if (cache.has(query)) return cache.get(query);
    await sleep(DELAY_MS);
    const found = await getJson(`${RXNAV}/rxcui.json?name=${encodeURIComponent(query)}`);
    const id = found && found.idGroup && found.idGroup.rxnormId && found.idGroup.rxnormId[0];
    let hit = { _id: query, rxcui: "", tty: "", name: "", status: "miss" };
    if (id) {
      await sleep(DELAY_MS);
      const prop = await getJson(`${RXNAV}/rxcui/${id}/properties.json`);
      const properties = (prop && prop.properties) || {};
      hit = {
        _id: query,
        rxcui: String(properties.rxcui || id),
        tty: properties.tty || "",
        name: properties.name || query,
        status: "found",
      };
    }
    cache.set(query, hit);
    await db.collection(COL.CACHE).updateOne({ _id: query }, { $set: hit }, { upsert: true });
    return hit;
  }

  const groupList = [...groups.values()];
  const limited = args.limit > 0 ? groupList.slice(0, args.limit) : groupList;
  const resolved = new Map();
  let queried = 0;
  let matchedGroups = 0;
  for (const row of limited) {
    queried += 1;
    let chosen = null;
    const alternatives = strengthPhrases(row.amount, row.unit);
    for (const strength of alternatives) {
      for (const phrase of row.phrases) {
        const query = `${row.ingredient_name} ${strength} ${phrase}`;
        const hit = await lookup(query);
        if (hit.rxcui && CLINICAL_TTY.has(hit.tty)) {
          chosen = { ...hit, query, phrase, strength };
          break;
        }
      }
      if (chosen) break;
    }
    const key = [row.ingredient_name, row.amount, row.unit, row.dosage_form].join("|");
    resolved.set(key, chosen);
    if (chosen) matchedGroups += 1;
    if (queried === limited.length || queried % 25 === 0) {
      console.log(`[lookup] ${queried}/${limited.length}，對到 ${matchedGroups}`);
    }
  }

  const now = new Date();
  const allow = new Set(limited.map((row) => [row.ingredient_name, row.amount, row.unit, row.dosage_form].join("|")));
  const docs = [];
  for (const row of classified) {
    const key = [row.ingredient_name, row.amount, row.unit, row.dosage_form].join("|");
    if (row.status === "pending" && args.limit > 0 && !allow.has(key)) continue;
    const hit = row.status === "pending" ? resolved.get(key) : null;
    docs.push({
      _id: row.medication_id,
      nhi_code: row.nhi_code,
      license_no: row.license_no,
      atc_code: row.atc_code,
      dosage_form: row.dosage_form,
      hl7_system: row.hl7_form_code ? row.hl7_system : "",
      hl7_form_code: row.hl7_form_code,
      hl7_form_display: row.hl7_form_display,
      ingredient_rxcui: row.ingredient_rxcui,
      ingredient_name: row.ingredient_name,
      strength_amount: row.amount || "",
      strength_unit: row.unit || "",
      query_name: hit ? hit.query : "",
      rxnorm_dose_form: hit ? hit.phrase : "",
      clinical_rxcui: hit ? hit.rxcui : "",
      clinical_name: hit ? hit.name : "",
      tty: hit ? hit.tty : "",
      status: hit ? "matched" : (row.status === "pending" ? "not_found" : row.status),
      source: "RxNorm exact name",
      fetched_at: now,
    });
  }

  if (args.limit > 0) {
    const ids = docs.map((doc) => doc._id);
    if (ids.length) await db.collection(COL.CLINICAL).deleteMany({ _id: { $in: ids } });
  } else {
    await db.collection(COL.CLINICAL).deleteMany({});
  }
  for (let i = 0; i < docs.length; i += 1000) {
    await db.collection(COL.CLINICAL).insertMany(docs.slice(i, i + 1000), { ordered: false });
  }
  await db.collection(COL.CLINICAL).createIndex({ nhi_code: 1 });
  await db.collection(COL.CLINICAL).createIndex({ status: 1 });
  await db.collection(COL.CLINICAL).createIndex({ clinical_rxcui: 1 });

  const summary = {};
  for (const doc of docs) summary[doc.status] = (summary[doc.status] || 0) + 1;
  console.log("[written]", docs.length, summary);
  if (args.limit === 0) {
    await db.collection(COL.IMPORT_LOGS).insertOne({
      source: "rxnorm_clinical_api",
      finished_at: now,
      drug_count: docs.length,
      matched: summary.matched || 0,
      not_found: summary.not_found || 0,
      combination: summary.combination || 0,
      no_form: summary.no_form || 0,
      no_strength: summary.no_strength || 0,
      no_ingredient: summary.no_ingredient || 0,
      dose_form_count: formDocs.length,
    });
  }
  await client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
