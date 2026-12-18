export const ORDER_DEMO = 'order-demo';
export const CASE_FILE = 'case-file';
export const FAVORITES = 'favorites';
export const TCM = 'tcm';

export const LIC = {
  active: ['許可證有效', 't-ok'],
  cancelled: ['許可證已註銷', 't-no'],
  expired: ['許可證過期', 't-no'],
  revoked: ['許可證廢止', 't-no'],
  no_license: ['無許可證', 't-gray'],
};
export const NHI = {
  paid: ['健保給付中', 't-blue'],
  not_paid: ['健保未給付', 't-gray'],
  not_listed: ['非健保品項', 't-gray'],
};
export const RX = {
  scd_matched: ['已對到臨床藥品 SCD', 't-ok'],
  ingredient_only: ['只對到成分', 't-warn'],
  partial_ingredient: ['部分成分對到', 't-warn'],
  no_match: ['尚未對到 RxNorm', 't-gray'],
  '': ['尚未對到 RxNorm', 't-gray'],
};

/** 給別台電腦點得開的網址：用 localhost 開時，換成這台電腦的內網 IP */
export function shareBase(meta) {
  const { protocol, hostname, port, origin } = window.location;
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
  if (!isLocal || !meta?.lanAddresses?.length) {
    if (port === '5173' && meta?.port) return `${protocol}//${hostname}:${meta.port}`;
    return origin;
  }
  const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
  const ip = [...meta.lanAddresses].sort((a, b) => rank(a) - rank(b))[0];
  return `${protocol}//${ip}:${meta.port || port || 8603}`;
}

export function detailUrl(meta, key) {
  return `${shareBase(meta)}/medication/${encodeURIComponent(key)}`;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}
