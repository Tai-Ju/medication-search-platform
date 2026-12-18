export const LOINC_DATA_SOURCE_LINKS = {
  LOINC: 'https://loinc.org/',
};

export const LOINC_HIERARCHY_OPTIONS = [
  { value: 'component_by_system', label: 'Component By System' },
  { value: 'component', label: 'Component' },
  { value: 'class', label: 'Class' },
  { value: 'system', label: 'System' },
  { value: 'method', label: 'Method' },
  { value: 'document_ontology', label: 'Document Ontology' },
  { value: 'panels', label: 'Panels' },
];

export function getSafeLoincSearchField() {
  return 'all';
}

export function getLoincFieldDisplayLabel(loincHierarchy = 'component_by_system') {
  const matched = LOINC_HIERARCHY_OPTIONS.find((item) => item.value === loincHierarchy);
  return matched?.label || 'Component By System';
}
