#!/usr/bin/env python3
"""AO 消费方契约正向与拒绝路径测试。"""
from __future__ import annotations

import argparse
import copy
import json
import os
from pathlib import Path

from ao_workspace.data_contract import ContractCompatibilityError, load_and_verify, verify_consumer_contract


def expect_rejection(contract: dict, label: str) -> None:
    try:
        verify_consumer_contract(contract)
    except ContractCompatibilityError:
        return
    raise AssertionError(f"未拒绝不兼容契约：{label}")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--contract", default=os.environ.get("DDA_CONTRACT_PATH"))
    args = parser.parse_args()
    if not args.contract:
        parser.error("请通过 --contract 或 DDA_CONTRACT_PATH 提供契约文件")
    report = load_and_verify(args.contract)
    valid = json.loads(Path(args.contract).read_text(encoding="utf-8"))

    incompatible = copy.deepcopy(valid)
    incompatible["version"] = "2.0.0"
    expect_rejection(incompatible, "主版本不兼容")

    too_old = copy.deepcopy(valid)
    too_old["version"] = "1.0.1"
    expect_rejection(too_old, "低于最低次版本 1.1.0")

    missing = copy.deepcopy(valid)
    missing["assets"] = [item for item in missing["assets"] if item["asset_id"] != "audience_portrait_fact"]
    expect_rejection(missing, "缺少画像事实")

    missing_member_fact = copy.deepcopy(valid)
    missing_member_fact["assets"] = [
        item for item in missing_member_fact["assets"] if item["asset_id"] != "fact_member_monthly_active"
    ]
    expect_rejection(missing_member_fact, "缺少老客召回月度消费活跃事实")

    missing_member_profile = copy.deepcopy(valid)
    missing_member_profile["assets"] = [
        item for item in missing_member_profile["assets"] if item["asset_id"] != "dim_member_profile"
    ]
    expect_rejection(missing_member_profile, "缺少老客召回会员档案")

    missing_gaps = copy.deepcopy(valid)
    missing_gaps["declared_gaps"] = ["transaction_amount", "refund"]
    expect_rejection(missing_gaps, "declared_gaps 缺少必需缺口")

    forbidden_vault = copy.deepcopy(valid)
    forbidden_vault["assets"].append(
        {"asset_id": "leak_vault", "table": "map_member_phone_vault", "domain": "member", "kind": "map"}
    )
    expect_rejection(forbidden_vault, "禁止表 map_member_phone_vault 暴露进公开资产")

    writable = copy.deepcopy(valid)
    writable["access"]["read_only"] = False
    expect_rejection(writable, "允许写入")

    duplicate_id = copy.deepcopy(valid)
    duplicate_id["assets"].append(dict(duplicate_id["assets"][0], table="dim_product_duplicate"))
    expect_rejection(duplicate_id, "重复资产：asset_id 重复")

    duplicate_table = copy.deepcopy(valid)
    duplicate_table["assets"].append(dict(duplicate_table["assets"][0], asset_id="product_style_duplicate"))
    expect_rejection(duplicate_table, "重复资产：表名重复")

    ods = copy.deepcopy(valid)
    ods["assets"][0]["table"] = "ods_product360_info_kv"
    expect_rejection(ods, "公开 ODS")

    # 兼容无逐资产 status 字段的真实 DDA 1.1.0 契约
    no_asset_status = copy.deepcopy(valid)
    for item in no_asset_status["assets"]:
        item.pop("status", None)
    assert verify_consumer_contract(no_asset_status)["result"] == "PASS"

    print(json.dumps({**report, "rejection_cases": 11}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
