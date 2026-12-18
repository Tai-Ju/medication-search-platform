import { Navigate, useParams } from 'react-router-dom';
import IcdPage from './IcdPage';
import LoincPage from './LoincPage';
import MedicationPage from './MedicationPage';
import { normalizeSystemToTab } from '../shared/utils/systemRouting';

export default function QueryPageRouter(props) {
  const { system } = useParams();

  if (!system) {
    return <IcdPage {...props} />;
  }

  const normalizedTab = normalizeSystemToTab(system);

  if (!normalizedTab) {
    return <Navigate to="/icd10" replace />;
  }

  if (normalizedTab === 'LOINC') {
    return <LoincPage {...props} />;
  }

  if (normalizedTab === 'MEDICATION') {
    return <MedicationPage {...props} />;
  }

  return <IcdPage {...props} />;
}
