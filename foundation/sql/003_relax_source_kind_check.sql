-- Audience Operation Workspace · 解除 source_kind 硬编码 CHECK（迁移 003）
-- 依据：docs/data-source-assessment/channel-brand-shop-account-schema-closeout.md
-- 授权：用户明确授权「在当前数据库恰好 18 张表且全部为空的前提下，通过一次带前置守卫的
--       事务迁移移除两处 CHECK」，并授权本次受控重建。
--
-- 目的：把来源枚举从数据库硬编码 CHECK 移到版本化控制面白名单
--       control/source_registry.yaml（全仓库唯一权威）。
--       此后新增来源只改控制配置＋对应新表迁移，不再因 source_kind 重建既有表。
--
-- 唯一允许的结构差异（相对 002 执行后的当前状态）：
--   meta_ingestion_batch.source_kind      : VARCHAR NOT NULL CHECK(IN ('product360','channel_shop_account'))
--                                        -> VARCHAR NOT NULL
--   meta_ingestion_source_file.source_kind: VARCHAR NOT NULL CHECK(IN ('product360','product_wide_lookup','channel_shop_account'))
--                                        -> VARCHAR NOT NULL
--   其余 18 张表的字段、字段顺序、类型、可空性、默认值、主键、外键、UNIQUE 与其他 CHECK 全部保留。
--   外键总数保持 55；CHECK 总数由 14 降为 12。
--
-- 为什么仍需重建：DuckDB 1.4.4 未实现 ALTER TABLE ADD/DROP CONSTRAINT，
--   CREATE OR REPLACE TABLE 与 DROP TABLE ... CASCADE 均被外键依赖拒绝（002 已实测记录）。
--
-- 前置守卫（执行前必须全部断言通过，任一不满足立即停止，不 DROP、不写库）：
--   1. 数据库路径严格为仓库内 data/aow.duckdb。
--   2. main schema 恰好 18 张预期表，无未预期表。
--   3. 18 张表 COUNT(*) 全部为 0。
--   4. 两处 source_kind 当前确为包含 'channel_shop_account' 的预期 CHECK。
--   5. 尚未处于 003 已迁移状态（两处 source_kind CHECK 仍存在）。
--   6. 字段、主外键、UNIQUE、其他 CHECK 与 002 执行后的基线零漂移。
--
-- 一次性迁移：本脚本不可重复执行；已迁移状态下守卫必须拒绝，不得重复 DROP 或重建。
--   001、002、003 都是带特定前置条件的一次性历史迁移，不是可在任意环境重复执行的脚本。
--   已有业务数据的环境不得直接运行这些空库重建迁移。
--
-- 边界：只含 DDL；不 INSERT、不 COPY、不 CTAS、不写入任何业务或元数据记录；
--       不修改 001/002 文件；不重跑 002；不操作其他数据库文件；单事务，失败自动回滚。
-- DuckDB 版本：1.4.4（Python duckdb）

BEGIN TRANSACTION;

-- ------------------------------------------------------------------
-- 1) 按反向依赖顺序删除 18 张空表
-- ------------------------------------------------------------------
DROP TABLE main.rel_shop_account;
DROP TABLE main.dim_channel_account;
DROP TABLE main.dim_shop;
DROP TABLE main.dim_brand;
DROP TABLE main.ods_channel_shop_account_raw;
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
-- 2) 重建 18 张表：定义与 002 执行后状态逐字一致，仅移除两处 source_kind CHECK
-- ------------------------------------------------------------------

-- 2.1 meta_ingestion_batch（变更点：移除 source_kind 硬编码 CHECK）
CREATE TABLE main.meta_ingestion_batch (
    ingestion_id     VARCHAR NOT NULL,
    source_kind      VARCHAR NOT NULL,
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

-- 2.2 meta_source_file（与当前状态完全一致）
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

-- 2.3 meta_ingestion_source_file（变更点：移除 source_kind 硬编码 CHECK）
CREATE TABLE main.meta_ingestion_source_file (
    ingestion_id     VARCHAR NOT NULL,
    source_file_id   VARCHAR NOT NULL,
    source_kind      VARCHAR NOT NULL,
    parse_status     VARCHAR NOT NULL CHECK (parse_status IN ('pending','success','failed')),
    error_message    VARCHAR,
    created_at       TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (ingestion_id, source_file_id),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id)
);

-- 2.4 meta_ingestion_error（与当前状态完全一致）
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

-- 2.5 ods_product360_info_kv（与当前状态完全一致）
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

-- 2.6 ods_product360_skc_identity（与当前状态完全一致）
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

-- 2.7 ods_product360_sku_detail（与当前状态完全一致）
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

-- 2.8 ods_product360_attr_kv（与当前状态完全一致）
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

-- 2.9 dim_product（与当前状态完全一致）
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

-- 2.10 dim_product_skc（与当前状态完全一致）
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

-- 2.11 dim_product_sku（与当前状态完全一致）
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

-- 2.12 product_attr_snapshot（与当前状态完全一致）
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

-- 2.13 product_attr_value（与当前状态完全一致）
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

-- 2.14 ods_channel_shop_account_raw（与当前状态完全一致）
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

-- 2.15 dim_brand（与当前状态完全一致）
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

-- 2.16 dim_shop（与当前状态完全一致）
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

-- 2.17 dim_channel_account（与当前状态完全一致）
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

-- 2.18 rel_shop_account（与当前状态完全一致）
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
