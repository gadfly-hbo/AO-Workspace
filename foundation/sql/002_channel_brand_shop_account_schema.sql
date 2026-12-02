-- Audience Operation Workspace · 渠道品牌店铺账号底表空表 DDL（迁移 002）
-- 依据：docs/data-source-assessment/channel-brand-shop-account-table-design.md
--       字段设计已确认（用户 2026-12-02，S-1～S-9；S-4 保留 dim_shop.open_date）
-- 授权：用户 2026-12-02 确认「事务内全量重建」方案后执行。
--
-- 为什么需要重建而不是 ALTER：
--   DuckDB 1.4.4 未实现 ALTER TABLE ADD/DROP CONSTRAINT；CREATE OR REPLACE TABLE 与
--   DROP TABLE ... CASCADE 均被外键依赖拒绝。meta_ingestion_batch 被 11 张表引用、
--   meta_ingestion_source_file 被 10 张表引用，因此扩展这两处 source_kind CHECK 值域
--   只能在单事务内按反向依赖顺序重建。已在副本库验证：13 表 / 36 外键 / 全 0 行 / 商品字段零漂移。
--
-- 前置条件（执行前必须核实，否则不得执行）：
--   1. main schema 恰好 13 张表，且全部 COUNT(*) = 0（重建无数据损失）。
--   2. 本迁移为一次性迁移，不可重复执行；已处于 18 表状态时不得再次运行。
--
-- 边界：
--   * 只创建空表结构；不 INSERT、不 COPY、不 CTAS、不写入任何业务或元数据记录。
--   * 不修改 foundation/sql/001_product_info_schema.sql 文件。
--   * 13 张既有表的定义逐字复用 001，唯一差异是两处 source_kind CHECK 增加 'channel_shop_account'。
--   * 不修改已确认的商品表字段、类型、可空性、默认值、主键、外键、唯一性与其余 CHECK。
-- DuckDB 版本：1.4.4（Python duckdb）

BEGIN TRANSACTION;

-- ------------------------------------------------------------------
-- 1) 按反向依赖顺序删除 13 张空表
-- ------------------------------------------------------------------
DROP TABLE main.product_attr_value;
DROP TABLE main.product_attr_snapshot;
DROP TABLE main.dim_product_sku;
DROP TABLE main.dim_product_skc;
DROP TABLE main.dim_product;
DROP TABLE main.ods_product360_attr_kv;
DROP TABLE main.ods_product360_sku_detail;
DROP TABLE main.ods_product360_skc_identity;
DROP TABLE main.ods_product360_info_kv;
DROP TABLE main.meta_ingestion_error;
DROP TABLE main.meta_ingestion_source_file;
DROP TABLE main.meta_source_file;
DROP TABLE main.meta_ingestion_batch;

-- ------------------------------------------------------------------
-- 2) 逐字重建 001 的 13 张表；仅两处 source_kind CHECK 扩展值域
-- ------------------------------------------------------------------

-- 2.1 meta_ingestion_batch（变更点：source_kind 增加 'channel_shop_account'）
CREATE TABLE main.meta_ingestion_batch (
    ingestion_id     VARCHAR NOT NULL,
    source_kind      VARCHAR NOT NULL CHECK (source_kind IN ('product360','channel_shop_account')),
    mapping_version  VARCHAR NOT NULL,
    importer_version VARCHAR NOT NULL,
    manifest_hash    VARCHAR NOT NULL,
    status           VARCHAR NOT NULL CHECK (status IN ('pending','running','success','failed','rolled_back')),
    started_at       TIMESTAMP,
    finished_at      TIMESTAMP,
    error_code       VARCHAR,
    error_message    VARCHAR,
    created_at       TIMESTAMP NOT NULL DEFAULT current_timestamp,
    updated_at       TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (ingestion_id)
);

-- 2.2 meta_source_file（与 001 完全一致）
CREATE TABLE main.meta_source_file (
    source_file_id   VARCHAR NOT NULL,
    file_name        VARCHAR NOT NULL,
    file_sha256      VARCHAR NOT NULL,
    file_size_bytes  BIGINT NOT NULL,
    archive_sha256   VARCHAR,
    export_at        TIMESTAMP,
    created_at       TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (source_file_id),
    UNIQUE (file_sha256)
);

-- 2.3 meta_ingestion_source_file（变更点：source_kind 增加 'channel_shop_account'）
CREATE TABLE main.meta_ingestion_source_file (
    ingestion_id     VARCHAR NOT NULL,
    source_file_id   VARCHAR NOT NULL,
    source_kind      VARCHAR NOT NULL CHECK (source_kind IN ('product360','product_wide_lookup','channel_shop_account')),
    parse_status     VARCHAR NOT NULL CHECK (parse_status IN ('pending','success','failed')),
    error_message    VARCHAR,
    created_at       TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (ingestion_id, source_file_id),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id)
);

-- 2.4 meta_ingestion_error（与 001 完全一致）
CREATE TABLE main.meta_ingestion_error (
    error_id          VARCHAR NOT NULL,
    ingestion_id      VARCHAR NOT NULL,
    source_file_id    VARCHAR,
    source_sheet_name VARCHAR,
    source_row_no     INTEGER,
    source_field_name VARCHAR,
    error_code        VARCHAR NOT NULL,
    error_message     VARCHAR NOT NULL,
    severity          VARCHAR NOT NULL CHECK (severity IN ('fatal','error','warning')),
    created_at        TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (error_id),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 2.5 ods_product360_info_kv（与 001 完全一致）
CREATE TABLE main.ods_product360_info_kv (
    ingestion_id          VARCHAR NOT NULL,
    source_file_id        VARCHAR NOT NULL,
    source_sheet_name     VARCHAR NOT NULL CHECK (source_sheet_name IN ('商品信息')),
    source_field_name     VARCHAR NOT NULL,
    source_field_value_raw VARCHAR,
    source_row_no         INTEGER NOT NULL,
    source_col_no         INTEGER NOT NULL,
    created_at            TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (ingestion_id, source_file_id, source_field_name),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 2.6 ods_product360_skc_identity（与 001 完全一致）
CREATE TABLE main.ods_product360_skc_identity (
    ingestion_id         VARCHAR NOT NULL,
    source_file_id       VARCHAR NOT NULL,
    source_sheet_name    VARCHAR NOT NULL CHECK (source_sheet_name IN ('销售分析')),
    source_row_no        INTEGER NOT NULL CHECK (source_row_no = 1),
    source_col_no        INTEGER NOT NULL CHECK (source_col_no >= 3),
    source_cell_value_raw VARCHAR NOT NULL,
    created_at           TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (ingestion_id, source_file_id, source_col_no),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 2.7 ods_product360_sku_detail（与 001 完全一致）
CREATE TABLE main.ods_product360_sku_detail (
    ingestion_id      VARCHAR NOT NULL,
    source_file_id    VARCHAR NOT NULL,
    source_sheet_name VARCHAR NOT NULL CHECK (source_sheet_name IN ('尺码段分析')),
    source_row_no     INTEGER NOT NULL,
    sku_code_raw      VARCHAR NOT NULL,
    size_band_raw     VARCHAR NOT NULL,
    created_at        TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (ingestion_id, source_file_id, source_row_no),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 2.8 ods_product360_attr_kv（与 001 完全一致）
CREATE TABLE main.ods_product360_attr_kv (
    ingestion_id         VARCHAR NOT NULL,
    source_file_id       VARCHAR NOT NULL,
    source_sheet_name    VARCHAR NOT NULL CHECK (source_sheet_name IN ('属性分析')),
    source_row_no        INTEGER NOT NULL,
    source_attr_name     VARCHAR NOT NULL,
    source_attr_value_raw VARCHAR,
    created_at           TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (ingestion_id, source_file_id, source_row_no),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 2.9 dim_product（与 001 完全一致）
CREATE TABLE main.dim_product (
    product_id      VARCHAR NOT NULL,
    style_code      VARCHAR NOT NULL,
    base_style_code VARCHAR NOT NULL,
    brand_id        VARCHAR NOT NULL,
    brand_code      VARCHAR NOT NULL,
    brand_name      VARCHAR NOT NULL,
    product_name    VARCHAR NOT NULL,
    source_file_id  VARCHAR NOT NULL,
    ingestion_id    VARCHAR NOT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT current_timestamp,
    updated_at      TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (product_id),
    UNIQUE (style_code),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 2.10 dim_product_skc（与 001 完全一致）
CREATE TABLE main.dim_product_skc (
    skc_id               VARCHAR NOT NULL,
    product_id           VARCHAR NOT NULL,
    skc_code             VARCHAR NOT NULL,
    color_code           VARCHAR,
    color_name           VARCHAR,
    source_file_id       VARCHAR NOT NULL,
    lookup_source_file_id VARCHAR,
    ingestion_id         VARCHAR NOT NULL,
    created_at           TIMESTAMP NOT NULL DEFAULT current_timestamp,
    updated_at           TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (skc_id),
    UNIQUE (skc_code),
    FOREIGN KEY (product_id) REFERENCES main.dim_product (product_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (lookup_source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id),
    FOREIGN KEY (ingestion_id, lookup_source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 2.11 dim_product_sku（与 001 完全一致）
CREATE TABLE main.dim_product_sku (
    sku_id               VARCHAR NOT NULL,
    skc_id               VARCHAR NOT NULL,
    sku_code             VARCHAR NOT NULL,
    size_code            VARCHAR,
    size_name            VARCHAR NOT NULL,
    sku_barcode          VARCHAR,
    source_file_id       VARCHAR NOT NULL,
    lookup_source_file_id VARCHAR,
    ingestion_id         VARCHAR NOT NULL,
    created_at           TIMESTAMP NOT NULL DEFAULT current_timestamp,
    updated_at           TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (sku_id),
    UNIQUE (sku_code),
    FOREIGN KEY (skc_id) REFERENCES main.dim_product_skc (skc_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (lookup_source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id),
    FOREIGN KEY (ingestion_id, lookup_source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 2.12 product_attr_snapshot（与 001 完全一致）
CREATE TABLE main.product_attr_snapshot (
    snapshot_id       VARCHAR NOT NULL,
    product_id        VARCHAR NOT NULL,
    snapshot_at       TIMESTAMP NOT NULL,
    valid_month       DATE,
    product_season    VARCHAR NOT NULL,
    attr_payload_hash VARCHAR NOT NULL,
    mapping_version   VARCHAR NOT NULL,
    source_file_id    VARCHAR NOT NULL,
    source_file_name  VARCHAR NOT NULL,
    source_file_sha256 VARCHAR NOT NULL,
    ingestion_id      VARCHAR NOT NULL,
    created_at        TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (snapshot_id),
    UNIQUE (product_id, source_file_id, attr_payload_hash, mapping_version),
    FOREIGN KEY (product_id) REFERENCES main.dim_product (product_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 2.13 product_attr_value（与 001 完全一致）
CREATE TABLE main.product_attr_value (
    snapshot_id      VARCHAR NOT NULL,
    attr_key         VARCHAR NOT NULL,
    attr_value_text  VARCHAR NOT NULL,
    value_type       VARCHAR NOT NULL CHECK (value_type IN ('text','number','date','boolean','code','enum','free_text','mixed')),
    source_attr_name VARCHAR NOT NULL,
    source_row_no    INTEGER NOT NULL,
    created_at       TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (snapshot_id, attr_key),
    FOREIGN KEY (snapshot_id) REFERENCES main.product_attr_snapshot (snapshot_id)
);

-- ------------------------------------------------------------------
-- 3) 创建 5 张渠道品牌店铺账号空表
-- ------------------------------------------------------------------

-- 3.1 ODS：原始文件一行，48 列原样保留（含 25 个仅 ODS 列与成交指标）
CREATE TABLE main.ods_channel_shop_account_raw (
    ingestion_id                        VARCHAR NOT NULL,
    source_file_id                      VARCHAR NOT NULL,
    source_sheet_name                   VARCHAR NOT NULL CHECK (source_sheet_name IN ('Sheet')),
    source_row_no                       INTEGER NOT NULL,
    channel_brand_raw                   VARCHAR,
    operation_mode_raw                  VARCHAR,
    channel_mode_raw                    VARCHAR,
    channel_l1_raw                      VARCHAR,
    channel_l2_raw                      VARCHAR,
    shop_code_raw                       VARCHAR,
    shop_name_raw                       VARCHAR,
    ka_name_raw                         VARCHAR,
    retailer_l1_code_raw                VARCHAR,
    retailer_l1_name_raw                VARCHAR,
    retailer_code_raw                   VARCHAR,
    retailer_name_raw                   VARCHAR,
    platform_raw                        VARCHAR,
    channel_type_raw                    VARCHAR,
    channel_grade_raw                   VARCHAR,
    commercial_group_raw                VARCHAR,
    project_name_raw                    VARCHAR,
    country_raw                         VARCHAR,
    province_raw                        VARCHAR,
    city_raw                            VARCHAR,
    city_tier_raw                       VARCHAR,
    store_ring_raw                      VARCHAR,
    shop_address_raw                    VARCHAR,
    cooperation_mode_l1_raw             VARCHAR,
    cooperation_mode_l2_raw             VARCHAR,
    company_entity_raw                  VARCHAR,
    store_age_class_raw                 VARCHAR,
    comparable_store_raw                VARCHAR,
    traffic_valid_store_raw             VARCHAR,
    business_area_raw                   VARCHAR,
    store_status_raw                    VARCHAR,
    open_date_raw                       VARCHAR,
    close_date_raw                      VARCHAR,
    first_retail_date_raw               VARCHAR,
    last_retail_date_raw                VARCHAR,
    last_refit_date_raw                 VARCHAR,
    last_upgrade_date_raw               VARCHAR,
    upgrade_type_raw                    VARCHAR,
    project_code_raw                    VARCHAR,
    project_grade_raw                   VARCHAR,
    shop_channel_action_raw             VARCHAR,
    refit_status_raw                    VARCHAR,
    image_generation_raw                VARCHAR,
    business_status_raw                 VARCHAR,
    close_reason_raw                    VARCHAR,
    account_nickname_raw                VARCHAR,
    account_uid_raw                     VARCHAR,
    terminal_transaction_current_raw    VARCHAR,
    created_at                          TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (ingestion_id, source_file_id, source_row_no),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 3.2 品牌身份：内部规范键 brand:森马，不含渠道来源前缀；跨源映射字段当前必须 NULL
CREATE TABLE main.dim_brand (
    brand_id              VARCHAR NOT NULL,
    brand_canonical_key   VARCHAR NOT NULL,
    brand_name            VARCHAR NOT NULL,
    brand_code            VARCHAR,
    product360_brand_id   VARCHAR,
    product360_brand_code VARCHAR,
    brand_mapping_status  VARCHAR NOT NULL CHECK (brand_mapping_status IN ('unmapped','mapped','conflict')),
    source_file_id        VARCHAR NOT NULL,
    ingestion_id          VARCHAR NOT NULL,
    created_at            TIMESTAMP NOT NULL DEFAULT current_timestamp,
    updated_at            TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (brand_id),
    UNIQUE (brand_canonical_key),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 3.3 店铺身份与渠道归属：20 个来源字段＋7 个技术字段
--     仅 open_date 一个 DATE 字段；不含地理/地址/面积/商业项目/重装优化/形象/关店原因/
--     其余日期/零售分析标记/账号列/成交指标
CREATE TABLE main.dim_shop (
    shop_id             VARCHAR NOT NULL,
    shop_code           VARCHAR NOT NULL,
    shop_name           VARCHAR NOT NULL,
    brand_id            VARCHAR NOT NULL,
    operation_mode      VARCHAR NOT NULL,
    channel_mode        VARCHAR NOT NULL,
    channel_l1          VARCHAR NOT NULL,
    channel_l2          VARCHAR NOT NULL,
    platform            VARCHAR NOT NULL,
    channel_type        VARCHAR NOT NULL,
    channel_grade       VARCHAR NOT NULL,
    retailer_l1_code    VARCHAR NOT NULL,
    retailer_l1_name    VARCHAR NOT NULL,
    retailer_code       VARCHAR NOT NULL,
    retailer_name       VARCHAR NOT NULL,
    ka_name             VARCHAR,
    cooperation_mode_l1 VARCHAR NOT NULL,
    cooperation_mode_l2 VARCHAR NOT NULL,
    company_entity      VARCHAR NOT NULL,
    store_status        VARCHAR NOT NULL,
    business_status     VARCHAR,
    open_date           DATE NOT NULL,
    source_file_id      VARCHAR NOT NULL,
    source_row_no       INTEGER NOT NULL,
    ingestion_id        VARCHAR NOT NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT current_timestamp,
    updated_at          TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (shop_id),
    UNIQUE (shop_code),
    FOREIGN KEY (brand_id) REFERENCES main.dim_brand (brand_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 3.4 平台账号身份：自然键 (platform, platform_account_uid)；不固定 shop_id；
--     不建 account_type / typical_scenario / status；昵称不加 UNIQUE
CREATE TABLE main.dim_channel_account (
    account_id           VARCHAR NOT NULL,
    platform             VARCHAR NOT NULL,
    platform_account_uid VARCHAR NOT NULL,
    account_nickname     VARCHAR NOT NULL,
    brand_id             VARCHAR NOT NULL,
    source_file_id       VARCHAR NOT NULL,
    source_row_no        INTEGER NOT NULL,
    ingestion_id         VARCHAR NOT NULL,
    created_at           TIMESTAMP NOT NULL DEFAULT current_timestamp,
    updated_at           TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (account_id),
    UNIQUE (platform, platform_account_uid),
    FOREIGN KEY (brand_id) REFERENCES main.dim_brand (brand_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

-- 3.5 店铺账号关系：复合主键，不生成代理键；不虚构关系类型/生效失效时间；不含成交指标
CREATE TABLE main.rel_shop_account (
    shop_id        VARCHAR NOT NULL,
    account_id     VARCHAR NOT NULL,
    source_file_id VARCHAR NOT NULL,
    source_row_no  INTEGER NOT NULL,
    ingestion_id   VARCHAR NOT NULL,
    created_at     TIMESTAMP NOT NULL DEFAULT current_timestamp,
    updated_at     TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (shop_id, account_id),
    FOREIGN KEY (shop_id) REFERENCES main.dim_shop (shop_id),
    FOREIGN KEY (account_id) REFERENCES main.dim_channel_account (account_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (ingestion_id, source_file_id) REFERENCES main.meta_ingestion_source_file (ingestion_id, source_file_id)
);

COMMIT;
