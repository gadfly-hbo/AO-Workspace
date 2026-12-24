#!/usr/bin/env python3
"""AO 对 DDA 公共契约的消费方检查；仅使用标准库，不导入 DDA 源码。"""
from __future__ import annotations

import hashlib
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


def _parse_semver(version: Any) -> tuple[int, int, int]:
    if not isinstance(version, str) or not version.strip():
        raise ContractCompatibilityError("契约版本格式无效")
    parts = version.strip().split(".")
    if len(parts) != 3 or not all(part.isdigit() for part in parts):
        raise ContractCompatibilityError("契约版本格式无效")
    return int(parts[0]), int(parts[1]), int(parts[2])


def verify_consumer_contract(
    contract: dict[str, Any],
    consumption: dict[str, Any] | None = None,
) -> dict[str, Any]:
    consumption = consumption or load_consumption()
    required_assets = set(consumption["required_assets"])
    required_gaps = set(consumption.get("required_declared_gaps", []))
    forbidden_public_tables = set(consumption.get("forbidden_public_tables", []))
    supported_major = int(consumption["supported_major"])
    if contract.get("contract_id") != consumption["contract_id"]:
        raise ContractCompatibilityError("契约 ID 不兼容")
    semver = _parse_semver(contract.get("version"))
    if semver[0] != supported_major:
        raise ContractCompatibilityError(f"AO 支持主版本 {supported_major}，实际为 {semver[0]}")
    min_version = consumption.get("min_version")
    if min_version is not None and semver < _parse_semver(min_version):
        raise ContractCompatibilityError(
            f"契约版本 {contract.get('version')} 低于消费方最低要求 {min_version}"
        )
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
    forbidden_exposed = sorted(set(tables) & forbidden_public_tables)
    if forbidden_exposed:
        raise ContractCompatibilityError(f"禁止进入公开资产的表暴露在契约中：{forbidden_exposed}")
    if set(tables) & set(contract.get("non_public_tables", [])):
        raise ContractCompatibilityError("公共资产与非公开表存在交集")

    version = contract["version"]
    monthly = contract.get("member_semantics")
    profiles = consumption["recall_monthly"]
    package = monthly.get("coverage_snapshot_id") if isinstance(monthly, dict) else None
    choices = profiles.get(package, {}) if isinstance(package, str) else {}
    if version not in choices or choices[version] != contract.get("schema_migration"):
        raise ContractCompatibilityError("月度契约、迁移与快照组合不在已核范围")
    required_member = {"fact_member_monthly_active", "dim_member_profile"}
    if package == "SNAP-202611-002" and not any(
        a.get("asset_id") == "shop" and a.get("table") == "dim_shop" and a.get("status", "available") == "available"
        for a in assets
    ):
        raise ContractCompatibilityError("002 缺少可用的门店维度")
    order_digests = consumption["member_order_semantics_sha256"]
    if version in order_digests:
        order = contract.get("member_order_semantics")
        if not isinstance(order, dict) or not all(
            isinstance(order.get(k), str) and order[k].strip() for k in ("amount_rule", "refund_rule")
        ):
            raise ContractCompatibilityError("缺少会员订单金额与退款范围声明")
        if version == "1.3.1" and (order.get("snapshot_kind"), order.get("coverage_snapshot_id")) != (
            "member_order_fact", "SNAP-202611-003"
        ):
            raise ContractCompatibilityError("订单快照身份不符")
        canonical = json.dumps(order, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()
        if hashlib.sha256(canonical).hexdigest() != order_digests[version]:
            raise ContractCompatibilityError("订单事实口径或适用范围变更，须重新核验")
        required_member.add("fact_member_order_line")
        required_gaps = set(consumption["member_order_declared_gaps"])
    if not required_member <= {
        a["asset_id"] for a in assets
        if a.get("table") == a["asset_id"] and a.get("status", "available") == "available"
    }:
        raise ContractCompatibilityError("会员资产缺失、不可用或表名不符")

    declared_gaps_raw = contract.get("declared_gaps")
    if required_gaps:
        if not isinstance(declared_gaps_raw, list) or any(
            not isinstance(item, str) or not item for item in declared_gaps_raw
        ):
            raise ContractCompatibilityError("契约缺少有效的 declared_gaps 清单")
        missing_gaps = sorted(required_gaps - set(declared_gaps_raw))
        if missing_gaps:
            raise ContractCompatibilityError(f"契约 declared_gaps 缺少必需缺口声明：{missing_gaps}")

        if len(declared_gaps_raw) != len(required_gaps):
            raise ContractCompatibilityError("declared_gaps 重复或未核准")

    return {
        "result": "PASS",
        "monthly_snapshot_id": package,
        "monthly_unsupported": sorted(consumption["required_declared_gaps"]),
        "contract_id": consumption["contract_id"],
        "contract_version": contract["version"],
        "consumption_version": consumption["consumption_version"],
        "required_assets": sorted(required_assets),
        "required_declared_gaps": sorted(required_gaps),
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
