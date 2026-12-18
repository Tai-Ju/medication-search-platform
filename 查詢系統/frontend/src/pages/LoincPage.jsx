import { useNavigate } from 'react-router-dom';

import LoincSearchHeader from '../features/loinc/components/LoincSearchHeader';
import { LOINC_MODULE_CONFIG } from '../features/loinc/config/loincModuleConfig';
import { useLoincSearch } from '../features/loinc/hooks/useLoincSearch';
import TerminologyWorkbench from '../features/shared/components/TerminologyWorkbench';

export default function LoincPage(props) {
  const navigate = useNavigate();

  return (
    <TerminologyWorkbench
      {...props}
      moduleConfig={LOINC_MODULE_CONFIG}
      SearchHeaderComponent={LoincSearchHeader}
      useSearchHook={useLoincSearch}
      onHome={() => navigate('/', { replace: false })}
    />
  );
}
