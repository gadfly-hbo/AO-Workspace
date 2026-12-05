#!/usr/bin/env python3
"""AO 仓库边界静态检查：递归整个现行工作树。

扫描排除 `.git/`、`.local/`、`__pycache__/`。`.local/` 是不入 Git 的本地归档与证据区，另出文件清单，
且不得存放数据库或原始业务数据文件。检查用路径与 AST，不做全仓库字符串一刀切；
本文件自身的违规模式常量不参与源码扫描，避免自误报。
"""
from __future__ import annotations

import argparse
import ast
import fnmatch
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SELF = Path(__file__).resolve()
EXCLUDED_DIR_NAMES = {".git", ".local", "__pycache__"}

REQUIRED_FILES = [
    "AGENTS.md", "README.md", ".gitignore",
    "contracts/dda-consumption-v1.json",
    "docs/engineering-workflow.md", "docs/product-architecture.md",
    "docs/collaboration/dda-collaboration.md",
    "src/ao_workspace/__init__.py", "src/ao_workspace/data_contract.py",
    "tests/consumer/verify_dda_contract.py", "tests/consumer/verify_repository_boundary.py",
    "openspec/README.md",
]
# DDA 已拥有的数据库工程目录名与控制面文件不得回流 AO；领域数据库与原始业务数据文件不得进入工作树
FORBIDDEN_DIR_NAMES = ("foundation", "control", "数据源接收", "仓库定稿参考", "候选复核", "01_原始只读", "aow-data-ingestion")
FORBIDDEN_FILE_NAMES = ("source_registry.yaml", "数据库底表建设流程规范.md")
DB_AND_RAW_SUFFIXES = (".duckdb", ".duckdb.wal", ".wal", ".db", ".sqlite", ".sqlite3",
                       ".xlsx", ".xls", ".csv", ".mhtml", ".mht", ".parquet")
FORBIDDEN_FILE_GLOBS = ("*.sql", "verify_*_schema.py") + tuple("*" + s for s in DB_AND_RAW_SUFFIXES)
DDA_REPO_DIR = "Domain-" + "Data-" + "Assets"
DDA_PACKAGE = "domain_" + "data_" + "assets"
DDL_PATH_RE = re.compile(r"(^|/)foundation/sql/|(^|/)0\d\d_[a-z0-9_]+\.sql$")
PRODUCT_SOURCE_PREFIXES = ("src/", "tests/")


def walk(base):
    """不跟随符号链接；返回 (文件相对路径, 目录相对路径, 符号链接相对路径)。"""
    files, dirs, links = [], [], []
    for dirpath, dirnames, filenames in os.walk(base, followlinks=False):
        dirnames[:] = sorted(d for d in dirnames if d not in EXCLUDED_DIR_NAMES)
        for name in dirnames:
            full = os.path.join(dirpath, name)
            if os.path.islink(full):
                links.append(os.path.relpath(full, base))
            else:
                dirs.append(os.path.relpath(full, base))
        for name in sorted(filenames):
            full = os.path.join(dirpath, name)
            rel = os.path.relpath(full, base)
            if os.path.islink(full):
                links.append(rel)
            elif os.path.isfile(full):
                files.append(rel)
    return files, dirs, links


def string_literals(tree):
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            yield node.value


def scan(base=ROOT):
    files, dirs, links = walk(base)
    findings = []
    prefix = "" if base == ROOT else os.path.relpath(base, ROOT) + "/"
    for rel in REQUIRED_FILES:
        if not (ROOT / rel).is_file():
            findings.append({"rule": "REQUIRED_FILE_MISSING", "path": rel})
    for rel in dirs:
        name = os.path.basename(rel)
        if name in FORBIDDEN_DIR_NAMES:
            findings.append({"rule": "FORBIDDEN_DIR", "path": prefix + rel})
    for rel in files:
        name = os.path.basename(rel)
        shown = prefix + rel
        if name in FORBIDDEN_FILE_NAMES:
            findings.append({"rule": "FORBIDDEN_FILE_NAME", "path": shown})
        matched = next((g for g in FORBIDDEN_FILE_GLOBS if fnmatch.fnmatchcase(name, g)), None)
        if matched:
            findings.append({"rule": "FORBIDDEN_FILE_PATTERN", "path": shown, "pattern": matched})
        if name.endswith(".py"):
            findings.extend(scan_python(Path(base) / rel, shown))
    for rel in links:
        target = os.path.realpath(ROOT / rel)
        if not target.startswith(os.path.realpath(str(ROOT)) + os.sep):
            findings.append({"rule": "SYMLINK_ESCAPES_WORKSPACE", "path": prefix + rel, "target": target})
    return findings, files, dirs, links


def scan_python(path, shown):
    findings = []
    try:
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    except (SyntaxError, UnicodeDecodeError, OSError):
        return [{"rule": "PY_UNPARSEABLE", "path": shown}]
    if path.resolve() == SELF:
        return []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            if any(alias.name.split(".")[0] == DDA_PACKAGE for alias in node.names):
                findings.append({"rule": "PY_IMPORTS_DDA_SOURCE", "path": shown})
        elif isinstance(node, ast.ImportFrom):
            if node.module and node.module.split(".")[0] == DDA_PACKAGE:
                findings.append({"rule": "PY_IMPORTS_DDA_SOURCE", "path": shown})
        elif isinstance(node, ast.Call):
            func = node.func
            name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
            if name == "connect":
                read_only = [kw for kw in node.keywords if kw.arg == "read_only"]
                if not read_only or not (isinstance(read_only[0].value, ast.Constant) and read_only[0].value.value is True):
                    findings.append({"rule": "PY_DB_CONNECT_NOT_READ_ONLY", "path": shown})
    seen = set()
    for literal in string_literals(tree):
        checks = []
        if DDA_REPO_DIR in literal or re.search(r"(^|/)%s(/|$)" % re.escape(DDA_PACKAGE), literal):
            checks.append("PY_DDA_SOURCE_PATH_LITERAL")
        if DDL_PATH_RE.search(literal):
            checks.append("PY_DDA_DDL_REFERENCE")
        if shown.startswith(PRODUCT_SOURCE_PREFIXES) and literal.startswith("/Users/"):
            checks.append("PY_ABSOLUTE_HOME_PATH")
        for rule in checks:
            if (rule, literal) not in seen:
                seen.add((rule, literal))
                findings.append({"rule": rule, "path": shown, "detail": literal[:80]})
    return findings


def local_listing():
    """`.local/` 另出文件清单；数据库与原始业务数据后缀不得出现。"""
    base = ROOT / ".local"
    if not base.is_dir():
        return {"present": False, "files": 0, "by_top": {}, "data_files": []}
    files, _, _ = walk(base)
    by_top, data = {}, []
    for rel in files:
        top = rel.split(os.sep)[0] if os.sep in rel else "(root)"
        by_top[top] = by_top.get(top, 0) + 1
        if rel.lower().endswith(DB_AND_RAW_SUFFIXES):
            data.append(".local/" + rel)
    return {"present": True, "files": len(files), "by_top": by_top, "data_files": data}


SELF_TEST_DIR = ROOT / ".boundary-self-test"
SAMPLES = {
    "deep/l2/l3/foundation/sql/009_sample.sql": "-- sample ddl\n",
    "deep/l2/control/source_registry.yaml": "sources: []\n",
    "deep/l2/数据源接收/batch/01_原始只读/sample.csv": "a,b\n1,2\n",
    "deep/l2/verify_product_info_schema.py": "",
    "deep/l2/ao_sample.duckdb": "",
    "deep/l2/ddl_runner.py": (
        "import domain_data_assets\n"
        "CLIENT = '/Users/sample/%s/src/%s/client.py'\n" % (DDA_REPO_DIR, DDA_PACKAGE)
        + "DDL = 'foundation/sql/001_x.sql'\n"
        + "import duckdb\n"
        + "duckdb.connect('ao_sample.duckdb')\n"
    ),
}
EXPECTED_RULES = ("FORBIDDEN_DIR", "FORBIDDEN_FILE_NAME", "FORBIDDEN_FILE_PATTERN", "PY_IMPORTS_DDA_SOURCE",
                  "PY_DDA_SOURCE_PATH_LITERAL", "PY_DDA_DDL_REFERENCE", "PY_DB_CONNECT_NOT_READ_ONLY")


def self_test():
    """在现行工作树深层放入临时违规样例，证明递归检查能发现，然后清理并核实。"""
    if SELF_TEST_DIR.exists():
        remove_sample_tree(SELF_TEST_DIR)
    created = []
    for rel, text in SAMPLES.items():
        target = SELF_TEST_DIR / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
        created.append(rel)
    detected = {}
    try:
        findings, _, _, _ = scan(SELF_TEST_DIR)
        for item in findings:
            detected.setdefault(item["rule"], []).append(item["path"])
    finally:
        remove_sample_tree(SELF_TEST_DIR)
    cleaned = not SELF_TEST_DIR.exists()
    missing = [rule for rule in EXPECTED_RULES if rule not in detected]
    return {"samples_created": len(created), "sample_root": str(SELF_TEST_DIR.relative_to(ROOT)),
            "detected": {k: len(v) for k, v in sorted(detected.items())}, "expected_rules": list(EXPECTED_RULES),
            "undetected_rules": missing, "cleanup_verified": cleaned, "pass": not missing and cleaned}


def remove_sample_tree(path):
    """只删样例目录内的单个文件，再逐层移除空目录。"""
    for dirpath, dirnames, filenames in os.walk(str(path), topdown=False):
        for name in filenames:
            os.unlink(os.path.join(dirpath, name))
        for name in dirnames:
            target = os.path.join(dirpath, name)
            if not os.path.islink(target):
                os.rmdir(target)
    os.rmdir(str(path))


def main():
    parser = argparse.ArgumentParser(description="AO 仓库边界递归检查")
    parser.add_argument("--local-listing", help="把 .local/ 文件清单写到指定 JSON 路径")
    args = parser.parse_args()
    findings, files, dirs, links = scan()
    probe = self_test()
    listing = local_listing()
    for rel in listing["data_files"]:
        findings.append({"rule": "LOCAL_DATA_OR_DB_FILE", "path": rel})
    if args.local_listing:
        base = ROOT / ".local"
        local_files, _, _ = walk(base) if base.is_dir() else ([], [], [])
        Path(args.local_listing).write_text(json.dumps(
            {"files": [{"path": ".local/" + rel, "size": os.path.getsize(base / rel)} for rel in local_files]},
            ensure_ascii=False, indent=1), encoding="utf-8")
    counts = {}
    for item in findings:
        counts[item["rule"]] = counts.get(item["rule"], 0) + 1
    passed = not findings and probe["pass"]
    print(json.dumps({"result": "PASS" if passed else "FAIL", "scanned_files": len(files), "scanned_dirs": len(dirs),
                      "symlinks": len(links), "required_files": len(REQUIRED_FILES),
                      "violations": len(findings), "violation_counts": counts, "self_test": probe,
                      "local_listing": {k: v for k, v in listing.items() if k != "data_files"} or {"present": False},
                      "local_data_files": listing["data_files"],
                      "findings": sorted(findings, key=lambda f: (f["rule"], f["path"]))}, ensure_ascii=False, indent=1))
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
