// path: backend/src/constants/collections.js
// MongoDB collection names for the unified database: search_system_db
// 注意：MongoDB 只有 database -> collection，這裡用「點號命名」模擬分類資料夾。

const COLLECTION_MAP = {
  ICD9: 'ICD_DB.ICD9',
  ICD10: 'ICD_DB.ICD10',
  ICD11: 'ICD_DB.ICD11',
  LOINC: 'Loinc_DB.loinc_terms',
  MEDICATION: 'Medication_DB.medication_item',
  DRUG: 'Medication_DB.medication_item',
};

const ICD_COLLECTIONS = {
  ICD9: 'ICD_DB.ICD9',
  ICD10: 'ICD_DB.ICD10',
  ICD11: 'ICD_DB.ICD11',
  ICD_9_10_11: 'ICD_DB.ICD_9_10_11',
  MAP_ICD9_TO_ICD10: 'ICD_DB.map_icd9_to_icd10',
  MAP_ICD10_TO_ICD11: 'ICD_DB.map_icd10_to_icd11',
};

const LOINC_COLLECTIONS = {
  PARTS: 'Loinc_DB.loinc_parts',
  TERMS: 'Loinc_DB.loinc_terms',
  TERM_PATHS: 'Loinc_DB.loinc_term_paths',
  TREE_NODES: 'Loinc_DB.loinc_tree_nodes',
  TREE_MAP: 'Loinc_DB.loinc_tree_map',
};

const MEDICATION_COLLECTIONS = {
  MEDICATIONS: 'Medication_DB.medication_item',
  MEDICATION_CODINGS: 'Medication_DB.medication_coding',
  ATC_CODES: 'Medication_DB.atc_code',
  RXNORM_ATC_MAP: 'Medication_DB.rxnorm_atc_map',
  RXNORM_CLINICAL: 'Medication_DB.rxnorm_clinical',
  DOSE_FORM_MAP: 'Medication_DB.dose_form_map',
  DAILYMED_SPL: 'Medication_DB.dailymed_spl',
};

const USER_COLLECTIONS = {
  USERS: 'USER_DB.users',
  FAVORITES: 'USER_DB.favorites',
};

const QUERY_HISTORY_COLLECTIONS = {
  QUERY_HISTORIES: 'Query_History_DB.query_histories',
};

const SYSTEM_COLLECTIONS = {
  IMPORT_LOGS: 'System_DB.import_logs',
  DATA_VERSION: 'System_DB.data_version',
};

const MAPPING_COLLECTION = ICD_COLLECTIONS.ICD_9_10_11;
const FAVORITES_COLLECTION = USER_COLLECTIONS.FAVORITES;
const USERS_COLLECTION = USER_COLLECTIONS.USERS;
const LOINC_TREE_NODES_COLLECTION = LOINC_COLLECTIONS.TREE_NODES;
const LOINC_TERMS_COLLECTION = LOINC_COLLECTIONS.TERMS;
const LOINC_TERM_PATHS_COLLECTION = LOINC_COLLECTIONS.TERM_PATHS;
const LOINC_TREE_MAP_COLLECTION = LOINC_COLLECTIONS.TREE_MAP;

const DEFAULT_SEARCH_SYSTEM_DB = 'search_system_db';

const COLLECTION_GROUPS = {
  ICD_DB: Object.values(ICD_COLLECTIONS),
  Loinc_DB: Object.values(LOINC_COLLECTIONS),
  Medication_DB: Object.values(MEDICATION_COLLECTIONS),
  USER_DB: Object.values(USER_COLLECTIONS),
  Query_History_DB: Object.values(QUERY_HISTORY_COLLECTIONS),
  System_DB: Object.values(SYSTEM_COLLECTIONS),
};

const ALL_COLLECTIONS = Object.values(COLLECTION_GROUPS).flat();

module.exports = {
  DEFAULT_SEARCH_SYSTEM_DB,
  COLLECTION_GROUPS,
  ALL_COLLECTIONS,
  COLLECTION_MAP,
  ICD_COLLECTIONS,
  LOINC_COLLECTIONS,
  MEDICATION_COLLECTIONS,
  USER_COLLECTIONS,
  QUERY_HISTORY_COLLECTIONS,
  SYSTEM_COLLECTIONS,
  MAPPING_COLLECTION,
  FAVORITES_COLLECTION,
  USERS_COLLECTION,
  LOINC_TREE_NODES_COLLECTION,
  LOINC_TERMS_COLLECTION,
  LOINC_TERM_PATHS_COLLECTION,
  LOINC_TREE_MAP_COLLECTION,
};
