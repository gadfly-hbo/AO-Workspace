import type { M5ChannelCode, M5FabeSlot } from './types.js';

const douyinShortVideoOrder = Object.freeze(['B', 'E', 'F/A', 'P'] as const);
const douyinLiveOrder = Object.freeze(['B', 'E', 'F/A', 'P'] as const);
const tmallJdPdpOrder = Object.freeze(['F', 'A', 'B', 'E'] as const);
const privateDomainOrder = Object.freeze(['B', 'A', 'E', 'P'] as const);
const offlineStoreOrder = Object.freeze(['B', 'F/A', 'E', 'P'] as const);

export const M5_RULES = Object.freeze({
  fabeSlotOrderByChannel: Object.freeze({
    douyin_short_video: douyinShortVideoOrder,
    douyin_live: douyinLiveOrder,
    tmall_jd_pdp: tmallJdPdpOrder,
    private_domain_1v1: privateDomainOrder,
    offline_store: offlineStoreOrder,
  } satisfies Readonly<Record<M5ChannelCode, readonly M5FabeSlot[]>>),
  highFrictionThreshold: 60,
  highFrictionSlotOrder: Object.freeze(['E', 'F', 'A', 'B'] as const),
  workOrderCodeFormat: 'CG-YYMM-NNNNN',
  workOrderSequenceDigits: 5,
  workOrderMonthlySequenceMax: 99999,
  discountComparisonTolerance: 1e-9,
});
