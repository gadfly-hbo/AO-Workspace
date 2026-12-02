-- Audience Operation Workspace · 商品信息底表空表 DDL
-- 依据：docs/data-source-assessment/product-info-table-design.md（字段设计已确认）
-- 边界：只创建 13 张空表结构；不 INSERT、不 COPY、不 CTAS、不写入业务数据。
-- DuckDB 版本：1.4.4（Python duckdb）

BEGIN TRANSACTION;

CREATE TABLE IF NOT EXISTS main.meta_ingestion_batch (
    ingestion_id     VARCHAR NOT NULL,
    source_kind      VARCHAR NOT NULL CHECK (source_kind IN ('product360')),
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

CREATE TABLE IF NOT EXISTS main.meta_source_file (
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

CREATE TABLE IF NOT EXISTS main.meta_ingestion_source_file (
    ingestion_id     VARCHAR NOT NULL,
    source_file_id   VARCHAR NOT NULL,
    source_kind      VARCHAR NOT NULL CHECK (source_kind IN ('product360','product_wide_lookup')),
    parse_status     VARCHAR NOT NULL CHECK (parse_status IN ('pending','success','failed')),
    error_message    VARCHAR,
    created_at       TIMESTAMP NOT NULL DEFAULT current_timestamp,
    PRIMARY KEY (ingestion_id, source_file_id),
    FOREIGN KEY (ingestion_id) REFERENCES main.meta_ingestion_batch (ingestion_id),
    FOREIGN KEY (source_file_id) REFERENCES main.meta_source_file (source_file_id)
);

CREATE TABLE IF NOT EXISTS main.meta_ingestion_error (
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

CREATE TABLE IF NOT EXISTS main.ods_product360_info_kv (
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

CREATE TABLE IF NOT EXISTS main.ods_product360_skc_identity (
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

CREATE TABLE IF NOT EXISTS main.ods_product360_sku_detail (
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

CREATE TABLE IF NOT EXISTS main.ods_product360_attr_kv (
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

CREATE TABLE IF NOT EXISTS main.dim_product (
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

CREATE TABLE IF NOT EXISTS main.dim_product_skc (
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

CREATE TABLE IF NOT EXISTS main.dim_product_sku (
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

CREATE TABLE IF NOT EXISTS main.product_attr_snapshot (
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

CREATE TABLE IF NOT EXISTS main.product_attr_value (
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

COMMIT;
