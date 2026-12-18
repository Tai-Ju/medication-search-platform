import { useNavigate } from 'react-router-dom';

import IcdSearchHeader from '../features/icd/components/IcdSearchHeader';
import { ICD_MODULE_CONFIG } from '../features/icd/config/icdModuleConfig';
import { useIcdSearch } from '../features/icd/hooks/useIcdSearch';
import TerminologyWorkbench from '../features/shared/components/TerminologyWorkbench';

export default function IcdPage(props) {
  const navigate = useNavigate();

  return (
    <TerminologyWorkbench
      {...props}
      moduleConfig={ICD_MODULE_CONFIG}
      SearchHeaderComponent={IcdSearchHeader}
      useSearchHook={useIcdSearch}
      onHome={() => navigate('/', { replace: false })}
    />
  );
}
