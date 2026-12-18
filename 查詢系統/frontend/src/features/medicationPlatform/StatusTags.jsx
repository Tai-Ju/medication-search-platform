import { LIC, NHI, RX } from './labels';

export default function StatusTags({ d }) {
  const lic = LIC[d.license_status] || [d.license_status || '狀態不明', 't-gray'];
  const nhi = NHI[d.nhi_status] || [d.nhi_status || '', 't-gray'];
  const rx = RX[d.rxnorm_status || ''] || RX[''];
  return (
    <>
      <span className={`tag ${lic[1]}`}>{lic[0]}</span>
      {nhi[0] ? <span className={`tag ${nhi[1]}`}>{nhi[0]}</span> : null}
      <span className={`tag ${rx[1]}`}>{rx[0]}</span>
    </>
  );
}
