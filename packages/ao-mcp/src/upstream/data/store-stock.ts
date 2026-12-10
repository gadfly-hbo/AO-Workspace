/**
 * 合成门店库存快照数据（synthetic：全部为虚构门店与库存，不含任何真实业务数据）。
 *
 * 对齐来源：逐字段对齐 `MOCK-07` 的 `store_stock_snapshot`
 * （`PROD-SYN-26Q4-303`，快照日 `2026-12-07`，四门店 × 可用库存 / 齐码数）。
 * 本模块只存放字面量数据，不含分支逻辑（覆盖率门禁排除纯数据模块）。
 */
import { deepFreeze } from '../../schemas/upstream.js';
import type { StoreStockOutput } from '../provider.js';

export const STORE_STOCK_SNAPSHOTS: readonly StoreStockOutput[] = deepFreeze([
  {
    product_id: 'PROD-SYN-26Q4-303',
    snapshot_date: '2026-12-07',
    store_stocks: [
      {
        shop_id: 'SHOP-SYN-KM-01',
        shop_name: '合成·昆明南屏街一店',
        available_stock_qty: 96,
        in_stock_sizes: 8,
        total_sizes: 9,
      },
      {
        shop_id: 'SHOP-SYN-CD-02',
        shop_name: '合成·成都春熙路二店',
        available_stock_qty: 12,
        in_stock_sizes: 5,
        total_sizes: 9,
      },
      {
        shop_id: 'SHOP-SYN-GZ-04',
        shop_name: '合成·广州天河四店',
        available_stock_qty: 40,
        in_stock_sizes: 6,
        total_sizes: 9,
      },
      {
        shop_id: 'SHOP-SYN-SZ-05',
        shop_name: '合成·苏州观前街五店',
        available_stock_qty: 25,
        in_stock_sizes: 7,
        total_sizes: 9,
      },
    ],
  },
]);