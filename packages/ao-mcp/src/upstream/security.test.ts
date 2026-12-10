import { describe, expect, it } from 'vitest';
import {
  NON_PUBLIC_TABLE_PREFIXES,
  UpstreamReadonlyError,
  WRITE_INTENT_MODES,
  WRITE_SQL_KEYWORDS,
  assertReadOnly,
  assertReadableTable,
  isNonPublicTable,
} from './security.js';

function errorOf(fn: () => unknown): UpstreamReadonlyError {
  try {
    fn();
  } catch (error) {
    if (error instanceof UpstreamReadonlyError) return error;
    throw error;
  }
  throw new Error('期望抛出 UpstreamReadonlyError');
}

describe('只读安全守卫：ods_* / meta_* 表名拒绝（AO-P2-02 / spec §5.4）', () => {
  it('前缀与写关键字常量与规格一致', () => {
    expect(NON_PUBLIC_TABLE_PREFIXES).toEqual(['ods_', 'meta_']);
    expect(WRITE_SQL_KEYWORDS).toEqual([
      'insert',
      'update',
      'delete',
      'drop',
      'alter',
      'create',
      'truncate',
    ]);
    expect(WRITE_INTENT_MODES).toContain('write');
    expect(WRITE_INTENT_MODES).toContain('mutate');
  });

  it('isNonPublicTable 按规范化前缀判定（大小写与首尾空白）', () => {
    expect(isNonPublicTable('ods_product_style_raw')).toBe(true);
    expect(isNonPublicTable(' ODS_product_style_raw ')).toBe(true);
    expect(isNonPublicTable('Meta_ingest_batch')).toBe(true);
    expect(isNonPublicTable('\tmeta_quality_check_result\n')).toBe(true);
    expect(isNonPublicTable('dim_product_style')).toBe(false);
    expect(isNonPublicTable('dwd_product_attr_snapshot')).toBe(false);
    expect(isNonPublicTable('dws_product_ops_snapshot')).toBe(false);
    expect(isNonPublicTable('fact_audience_portrait')).toBe(false);
    expect(isNonPublicTable('ods')).toBe(false);
    expect(isNonPublicTable('metadata_table')).toBe(false);
  });

  it('非字符串表名一律视为不可读', () => {
    expect(isNonPublicTable(undefined)).toBe(true);
    expect(isNonPublicTable(null)).toBe(true);
    expect(isNonPublicTable(42)).toBe(true);
    expect(isNonPublicTable(['dim_product_style'])).toBe(true);
  });

  it('assertReadableTable 对 ods_* / meta_* 抛 UPSTREAM_NON_PUBLIC_TABLE_DENIED', () => {
    for (const table of [
      'ods_product_style_raw',
      ' ODS_audience_portrait_raw ',
      'Meta_ingest_batch',
      'meta_lineage_edge',
    ]) {
      const error = errorOf(() => assertReadableTable(table));
      expect(error.code).toBe('UPSTREAM_NON_PUBLIC_TABLE_DENIED');
      expect(error.name).toBe('UpstreamReadonlyError');
      expect(error.message).toContain(table.trim());
    }
  });

  it('assertReadableTable 对公开表返回规范化表名', () => {
    expect(assertReadableTable('dim_product_style')).toBe('dim_product_style');
    expect(assertReadableTable('  DWD_Product_Attr_Snapshot  ')).toBe('dwd_product_attr_snapshot');
    expect(assertReadableTable('fact_audience_portrait')).toBe('fact_audience_portrait');
  });

  it('assertReadableTable 对空表名与非字符串 Fail-Closed', () => {
    for (const value of ['', '   ', undefined, null, 7, {}]) {
      const error = errorOf(() => assertReadableTable(value));
      expect(error.code).toBe('UPSTREAM_TABLE_NAME_INVALID');
    }
  });
});

describe('只读安全守卫：写意图拒绝（AO-P2-02 / spec §5.4）', () => {
  it('无意图或显式只读意图放行', () => {
    expect(() => assertReadOnly()).not.toThrow();
    expect(() => assertReadOnly({})).not.toThrow();
    expect(() => assertReadOnly({ write: false })).not.toThrow();
    expect(() => assertReadOnly({ mode: 'read' })).not.toThrow();
    expect(() => assertReadOnly({ mode: ' READ ' })).not.toThrow();
    expect(() => assertReadOnly({ operation: 'select' })).not.toThrow();
    expect(() => assertReadOnly({ query: 'select * from dim_product_style' })).not.toThrow();
    expect(() =>
      assertReadOnly({ query: 'select create_date, update_time from dim_product_style' }),
    ).not.toThrow();
  });

  it('write / mutate 标志被拒（UPSTREAM_WRITE_DENIED）', () => {
    for (const intent of [{ write: true }, { mutate: true }, { write: true, mutate: false }]) {
      const error = errorOf(() => assertReadOnly(intent));
      expect(error.code).toBe('UPSTREAM_WRITE_DENIED');
      expect(error.message).toContain('上游');
    }
  });

  it('写语义 mode / operation 被拒（含大小写与空白变体）', () => {
    for (const mode of ['write', ' WRITE ', 'Mutate', 'insert', 'ddl', 'upsert']) {
      const error = errorOf(() => assertReadOnly({ mode }));
      expect(error.code).toBe('UPSTREAM_WRITE_DENIED');
    }
    for (const operation of ['update', 'delete', 'replace']) {
      const error = errorOf(() => assertReadOnly({ operation }));
      expect(error.code).toBe('UPSTREAM_WRITE_DENIED');
    }
  });

  it('SQL 写关键字（大小写不敏感、含多语句）被拒', () => {
    for (const keyword of WRITE_SQL_KEYWORDS) {
      const queries = [
        `${keyword} from dim_product_style`,
        `SELECT 1; ${keyword.toUpperCase()} TABLE dim_product_style`,
        `  ${keyword}  `,
      ];
      for (const query of queries) {
        const error = errorOf(() => assertReadOnly({ query }));
        expect(error.code).toBe('UPSTREAM_WRITE_DENIED');
        expect(error.message).toContain('写');
      }
      const sqlError = errorOf(() => assertReadOnly({ sql: `${keyword} into public_asset` }));
      expect(sqlError.code).toBe('UPSTREAM_WRITE_DENIED');
    }
  });

  it('错误对象携带机器可读 code 且可被 instanceof 捕获', () => {
    const error = errorOf(() => assertReadOnly({ write: true }));
    expect(error).toBeInstanceOf(UpstreamReadonlyError);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('UpstreamReadonlyError');
    expect(error.code).toBe('UPSTREAM_WRITE_DENIED');
  });
});