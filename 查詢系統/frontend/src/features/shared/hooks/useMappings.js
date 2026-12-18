import { useEffect, useState } from 'react';
import { getMappings } from '../api/terminologyApi';

export const EMPTY_MAPPINGS = {
  icd9: null,
  icd10: null,
  icd11: null,
};

export function useMappings(selectedItem) {
  const [mappingResult, setMappingResult] = useState(EMPTY_MAPPINGS);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function loadMappings() {
      if (!selectedItem?.code || !selectedItem?.codeSystem) {
        setMappingResult(EMPTY_MAPPINGS);
        return;
      }

      if (!['ICD9', 'ICD10', 'ICD11'].includes(selectedItem.codeSystem)) {
        setMappingResult(EMPTY_MAPPINGS);
        return;
      }

      try {
        const data = await getMappings(
          {
            type: selectedItem.codeSystem,
            code: selectedItem.code,
          },
          controller.signal
        );

        if (!cancelled) {
          setMappingResult({
            icd9: data.icd9 || null,
            icd10: data.icd10 || null,
            icd11: data.icd11 || null,
          });
        }
      } catch (err) {
        if (err?.name !== 'AbortError') {
          console.error('loadMappings failed:', err);
        }

        if (!cancelled) {
          setMappingResult(EMPTY_MAPPINGS);
        }
      }
    }

    loadMappings();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [selectedItem]);

  return { mappingResult, setMappingResult };
}
