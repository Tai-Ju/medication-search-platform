export function getCodeSystem(item) {
  return String(item?.codeSystem || '').trim().toUpperCase();
}

export function isIcdSystem(system) {
  return ['ICD9', 'ICD10', 'ICD11'].includes(String(system || '').toUpperCase());
}

export function isMedicationSystem(system) {
  return ['MEDICATION', 'DRUG'].includes(String(system || '').toUpperCase());
}

export function isBranchItem(item) {
  const code = String(item?.code || '').trim().toUpperCase();
  const system = getCodeSystem(item);
  const nodeType = String(item?.extra?.node_type || item?.extra?.nodeType || item?.extra?.type || item?.type || '').toLowerCase();
  const hasChildren = Boolean(item?.extra?.has_children || item?.extra?.child_count > 0 || item?.hasChildren);

  if (system === 'LOINC') {
    return hasChildren || code.startsWith('LP') || ['loinc_group', 'group', 'class', 'category', 'panel'].includes(nodeType);
  }

  if (system === 'ICD10') {
    if (/^[A-Z]\d{2}(?:\.\d+)?-[A-Z]?\d{2}(?:\.\d+)?$/.test(code)) return true;
    return hasChildren || ['chapter', 'section', 'block', 'category', 'group'].includes(nodeType);
  }

  if (system === 'ICD9') {
    if (/^\d{3}(?:\.\d+)?-\d{3}(?:\.\d+)?$/.test(code)) return true;
    return hasChildren || ['chapter', 'section', 'block', 'category', 'group'].includes(nodeType);
  }

  if (system === 'ICD11') {
    if (/^\d{2}(?:-\d+)+$/.test(code)) return true;
    return hasChildren || ['chapter', 'section', 'block', 'category', 'group', 'node'].includes(nodeType);
  }

  if (system === 'MEDICATION' || system === 'DRUG') {
    return hasChildren || ['atc', 'group', 'category'].includes(nodeType);
  }

  return false;
}
