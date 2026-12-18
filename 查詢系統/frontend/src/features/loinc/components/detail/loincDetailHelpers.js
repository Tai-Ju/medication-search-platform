function renderLoincPath(item) {
  const pathText = item?.extra?.path_text || '';
  if (pathText) return pathText;

  const treePaths = item?.extra?.tree_paths;
  if (Array.isArray(treePaths) && treePaths[0]?.text_path?.length) {
    return treePaths[0].text_path.join(' > ');
  }

  return '';
}

export function getLoincMeta(item) {
  const extra = item?.extra || {};
  const componentEn = extra?.COMPONENT_EN || item?.en || extra?.LONG_COMMON_NAME || '';
  const componentZhHant = item?.zh || extra?.COMPONENT_ZH_TW || extra?.COMPONENT_ZH || extra?.COMPONENT_HANT || '';
  const componentZhHans = item?.cn || extra?.COMPONENT_ZH_CN || extra?.COMPONENT_CN || extra?.COMPONENT_HANS || componentZhHant || '';

  return {
    loincNum: item?.code || '--',
    componentEn,
    componentZhHant,
    componentZhHans,
    system: extra?.SYSTEM || '',
    systemZh: extra?.SYSTEM_ZH_TW || extra?.SYSTEM_ZH_CN || '',
    scaleTyp: extra?.SCALE_TYP || '',
    property: extra?.PROPERTY || '',
    propertyZh: extra?.PROPERTY_ZH_TW || extra?.PROPERTY_ZH_CN || '',
    timeAspect: extra?.TIME_ASPCT || '',
    methodTyp: extra?.METHOD_TYP || '',
    methodZh: extra?.METHOD_ZH_TW || extra?.METHOD_ZH_CN || '',
    statusVersion: [extra?.STATUS, extra?.VERSION_LAST_CHANGED || extra?.Version || extra?.VERSION].filter(Boolean).join(' / '),
    classType: [extra?.CLASS, extra?.CLASSTYPE].filter(Boolean).join(' / '),
    classZh: extra?.CLASS_ZH_TW || extra?.CLASS_ZH_CN || '',
    longCommonName: extra?.LONG_COMMON_NAME || '',
    shortName: extra?.SHORTNAME || '',
    consumerName: extra?.CONSUMER_NAME || '',
    definition: extra?.DEFINITION_DESCRIPTION || '',
    exampleUnits: extra?.EXAMPLE_UNITS || '',
    exampleUcumUnits: extra?.EXAMPLE_UCUM_UNITS || '',
    orderObs: extra?.ORDER_OBS || '',
    panelType: extra?.PANEL_TYPE || '',
    treePath: renderLoincPath(item),
    isFullTerm: Boolean(extra?.is_full_loinc_term),
  };
}
