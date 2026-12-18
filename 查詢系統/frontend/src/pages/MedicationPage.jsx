// 12/11 起藥物頁改用「用藥查詢平台」版面（依 用藥查詢平台_前端提案.html）。
// 舊的 TerminologyWorkbench 版本留在 _備份_20261211。
import MedicationPlatform from '../features/medicationPlatform/MedicationPlatform';

export default function MedicationPage(props) {
  return <MedicationPlatform {...props} />;
}
