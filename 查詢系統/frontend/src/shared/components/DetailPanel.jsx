import IcdDetailPanel from '../../features/icd/components/IcdDetailPanel';
import LoincDetailPanel from '../../features/loinc/components/LoincDetailPanel';
import MedicationDetailPanel from '../../features/medication/components/MedicationDetailPanel';
import { BranchDetailPanel, EmptyDetailPanel } from './detail/DetailEmptyState';
import { getCodeSystem, isBranchItem, isIcdSystem, isMedicationSystem } from './detail/detailGuards';

export default function DetailPanel({ item, mappingResult, isFavorite, onToggleFavorite }) {
  if (!item) return <EmptyDetailPanel />;

  const currentSystem = getCodeSystem(item);

  if (isBranchItem(item)) {
    return <BranchDetailPanel system={currentSystem} />;
  }

  if (currentSystem === 'LOINC') {
    return (
      <LoincDetailPanel
        item={item}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
      />
    );
  }

  if (isMedicationSystem(currentSystem)) {
    return (
      <MedicationDetailPanel
        item={item}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
      />
    );
  }

  if (isIcdSystem(currentSystem)) {
    return (
      <IcdDetailPanel
        item={item}
        mappingResult={mappingResult}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
      />
    );
  }

  return <BranchDetailPanel system={currentSystem} />;
}
