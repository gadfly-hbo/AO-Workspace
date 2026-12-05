#!/usr/bin/env python3
"""AO 对 DDA 公共契约的消费方检查；仅使用标准库，不导入 DDA 源码。"""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CONSUMPTION = ROOT / "contracts" / "dda-consumption-v1.json"


def load_consumption(path: str | Path = DEFAULT_CONSUMPTION) -> dict[str, Any]:
    with Path(path).open("r", encoding="utf-8") as handle:
        return json.load(handle)


class ContractCompatibilityError(ValueError):
    """DDA 契约不满足 AO 的最低消费要求。"""


def verify_consumer_contract(
    contract: dict[str, Any],
    consumption: dict[str, Any] | None = None,
) -> dict[str, Any]:
    consumption = consumption or load_consumption()
    required_assets = set(consumption["required_assets"])
    supported_major = int(consumption["supported_major"])
    if contract.get("contract_id") != consumption["contract_id"]:
        raise ContractCompatibilityError("契约 ID 不兼容")
    try:
        major = int(str(contract.get("version", "")).split(".", 1)[0])
    except ValueError as exc:
        raise ContractCompatibilityError("契约版本格式无效") from exc
    if major != supported_major:
        raise ContractCompatibilityError(f"AO 支持主版本 {supported_major}，实际为 {major}")
    if contract.get("status") != "active":
        raise ContractCompatibilityError("契约不是 active 状态")
    if contract.get("access", {}).get("read_only") is not True:
        raise ContractCompatibilityError("AO 只接受只读数据契约")

    assets = contract.get("assets")
    if not isinstance(assets, list) or not assets:
        raise ContractCompatibilityError("契约缺少资产清单")
    asset_ids = [item.get("asset_id") for item in assets]
    tables = [item.get("table") for item in assets]
    if None in asset_ids or len(set(asset_ids)) != len(asset_ids):
        raise ContractCompatibilityError("asset_id 缺失或重复")
    if None in tables or len(set(tables)) != len(tables):
        raise ContractCompatibilityError("资产表名缺失或重复")
    missing = sorted(required_assets - set(asset_ids))
    if missing:
        raise ContractCompatibilityError(f"缺少 AO 必需资产：{missing}")
    if any(str(table).startswith(("ods_", "meta_")) for table in tables):
        raise ContractCompatibilityError("AO 不消费 ODS 或接入元数据表")
    if set(tables) & set(contract.get("non_public_tables", [])):
        raise ContractCompatibilityError("公共资产与非公开表存在交集")

    return {
        "result": "PASS",
        "contract_id": consumption["contract_id"],
        "contract_version": contract["version"],
        "consumption_version": consumption["consumption_version"],
        "required_assets": sorted(required_assets),
        "available_assets": len(asset_ids),
        "dependency": "contract-file-only",
    }


def load_and_verify(path: str | Path) -> dict[str, Any]:
    contract_path = Path(path).resolve()
    with contract_path.open("r", encoding="utf-8") as handle:
        contract = json.load(handle)
    return verify_consumer_contract(contract)


def main() -> None:
    import argparse

    parser = argparse.ArgumentParser(description="AO 消费方契约检查")
    parser.add_argument("--contract", default=os.environ.get("DDA_CONTRACT_PATH"))
    args = parser.parse_args()
    if not args.contract:
        parser.error("请通过 --contract 或 DDA_CONTRACT_PATH 提供契约文件")
    print(json.dumps(load_and_verify(args.contract), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
