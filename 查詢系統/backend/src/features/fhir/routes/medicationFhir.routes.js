const express = require("express");
const { getDb } = require("../../../config/db");
const { requireAuth } = require("../../../middleware/auth");
const { getStore } = require("../../medication/dictionary");
const { findRow } = require("../../medication/platform");

const router = express.Router();
router.use(requireAuth);
const CLINICAL_TTY = new Set(["SCD", "SBD", "GPCK", "BPCK"]);
const PROFILE = "https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Medication-twcore";
const SYSTEMS = {
  fda: "https://twcore.mohw.gov.tw/ig/twcore/CodeSystem/medication-fda-tw",
  nhi: "https://twcore.mohw.gov.tw/ig/twcore/CodeSystem/medication-nhi-tw",
  rxnorm: "http://www.nlm.nih.gov/research/umls/rxnorm",
  atc: "http://www.whocc.no/atc",
  form: "http://terminology.hl7.org/CodeSystem/v3-orderableDrugForm",
};

const NLM_NOTICE = "This product uses publicly available data courtesy of the U.S. National Library of Medicine (NLM), National Institutes of Health, Department of Health and Human Services; NLM is not responsible for the product and does not endorse or recommend this or any other product.";

function escapeXml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function coding(system, code, display) {
  const value = String(code || "").trim();
  if (!value) return null;
  const row = { system, code: value };
  const text = String(display || "").trim();
  if (text) row.display = text;
  return row;
}

router.get("/Medication/:id", async (req, res) => {
  try {
    const id = decodeURIComponent(String(req.params.id || "")).trim();
    if (!id) return res.status(404).json({ message: "找不到這個藥品" });

    // 12/11 起先讀藥物字典（含自費藥、沒有健保代碼的藥），找不到再讀舊的健保藥表
    const store = await getStore();
    const row = findRow(store, id);
    if (row) return res.json(fromDictionary(row));

    const db = getDb();
    const item = await db.collection("Medication_DB.medication_item").findOne({
      $or: [{ nhi_code: id }, { license_no: id }],
    });
    if (!item) return res.status(404).json({ message: "找不到這個藥品" });

    const clinical = await db.collection("Medication_DB.rxnorm_clinical").findOne({ _id: String(item._id) });
    const rxnorm = clinical && CLINICAL_TTY.has(clinical.tty)
      ? coding(SYSTEMS.rxnorm, clinical.clinical_rxcui, clinical.clinical_name)
      : null;
    const codings = [
      coding(SYSTEMS.fda, item.license_no, item.name_zh),
      coding(SYSTEMS.nhi, item.nhi_code, item.name_en || item.name_zh),
      rxnorm,
      coding(SYSTEMS.atc, item.atc_code),
    ].filter(Boolean);

    const resource = {
      resourceType: "Medication",
      id: item.nhi_code || item.license_no,
      meta: { profile: [PROFILE] },
      language: "zh-TW",
      text: {
        status: "additional",
        div: `<div xmlns="http://www.w3.org/1999/xhtml" lang="zh-TW" xml:lang="zh-TW"><p>${escapeXml(item.name_zh || item.name_en || "")}</p><p>${escapeXml(NLM_NOTICE)}</p></div>`,
      },
      code: {
        coding: codings,
        text: item.name_zh || item.name_en || "",
      },
      status: "active",
    };
    if (clinical && clinical.hl7_form_code) {
      resource.form = {
        coding: [coding(SYSTEMS.form, clinical.hl7_form_code, clinical.hl7_form_display)].filter(Boolean),
        text: item.dosage_form || clinical.hl7_form_display || "",
      };
    }
    return res.json(resource);
  } catch (error) {
    console.error("fhir medication error:", error);
    return res.status(500).json({ message: "藥品查詢失敗" });
  }
});

function fromDictionary(row) {
  const d = row.d;
  const codings = [
    coding(SYSTEMS.fda, d.license_no, d.name_zh),
    coding(SYSTEMS.nhi, d.nhi_code, d.name_en || d.nhi_name_en || d.name_zh),
    row.rx && row.rx.rxnorm_scd_rxcui ? coding(SYSTEMS.rxnorm, row.rx.rxnorm_scd_rxcui, row.rx.rxnorm_scd_name) : null,
    coding(SYSTEMS.atc, row.atc, row.atcName),
  ].filter(Boolean);
  const name = d.name_zh || d.nhi_name_zh || d.name_en || d.nhi_name_en || "";
  const resource = {
    resourceType: "Medication",
    id: row.key.replace(/[^A-Za-z0-9\-.]/g, "") || undefined,
    meta: { profile: [PROFILE] },
    language: "zh-TW",
    text: {
      status: "additional",
      div: `<div xmlns="http://www.w3.org/1999/xhtml" lang="zh-TW" xml:lang="zh-TW"><p>${escapeXml(name)}</p>${row.rx ? `<p>${escapeXml(NLM_NOTICE)}</p>` : ""}</div>`,
    },
    code: { coding: codings, text: name },
    status: d.license_status === "active" || d.nhi_status === "paid" ? "active" : "inactive",
  };
  if (!resource.id) delete resource.id;
  if (row.form) resource.form = { text: row.form };
  return resource;
}

module.exports = router;
