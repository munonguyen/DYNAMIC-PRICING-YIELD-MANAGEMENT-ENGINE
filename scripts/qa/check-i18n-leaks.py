#!/usr/bin/env python3
"""Canonical ArenaPulse i18n parity, MessageFormat, and Vietnamese leak checker.

Checks:
1. Web (`frontend/src/shared/i18n/locales/{vi,en}.json`) and Mobile
   (`mobile/src/i18n/locales/{vi,en}.json`) key parity, non-empty values,
   and `{{var}}` interpolation placeholder parity.
2. Backend (`src/main/resources/messages{,_vi,_en}.properties`) UTF-8 /
   continuation-line parsing, 3-way key parity, non-empty values, `{N}`
   placeholder index parity, and MessageFormat single-apostrophe escaping.
3. Hardcoded Vietnamese string leak scan (diacritics + unaccented Vietnamese
   user-facing phrases) across Web, Mobile, Backend Java, and Email templates,
   respecting active `codex` claims in `.git/arena-agent-sync/state.json`
   unless `--include-claimed` is passed.
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from typing import Any


REPO_ROOT = Path(__file__).resolve().parents[2]

ACTIVE_CLAIM_STATES = {"working", "blocked", "review"}

WEB_LOCALES = (
    "frontend/src/shared/i18n/locales/vi.json",
    "frontend/src/shared/i18n/locales/en.json",
)
MOBILE_LOCALES = (
    "mobile/src/i18n/locales/vi.json",
    "mobile/src/i18n/locales/en.json",
)
BACKEND_BUNDLES = (
    "src/main/resources/messages.properties",
    "src/main/resources/messages_vi.properties",
    "src/main/resources/messages_en.properties",
)

ALLOWLISTED_BACKEND_FILES = {
    "src/main/java/com/yieldengine/i18n/DynamicTranslationService.java",
    "src/main/java/com/yieldengine/config/DefaultAccountsSeeder.java",
}

VN_DIACRITIC_RE = re.compile(
    r"[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]",
    re.IGNORECASE,
)

UNACCENTED_VN_PHRASES = (
    "Ma xac thuc",
    "Dat san",
    "Thanh toan dat san",
    "Het han sau",
    "Khong chia se",
    "Hoan tien giao dich",
    "Vui long",
    "Khong tim thay",
    "Khong hop le",
    "Cho thanh toan",
    "Da thanh toan",
    "Xin chao",
    "Mat khau",
    "Dang nhap",
    "Tai khoan",
)
UNACCENTED_VN_RE = re.compile(
    r"\b(?:" + "|".join(re.escape(phrase) for phrase in UNACCENTED_VN_PHRASES) + r")\b",
    re.IGNORECASE,
)

# Character-normalization helpers across JS/TS/Java that map đ/Đ -> d/D.
NORMALIZATION_PATTERNS = (
    re.compile(r"\.(?:replace|replaceAll)\(\s*/[đĐ]/g?i?\s*,\s*['\"][dD]['\"]\s*\)"),
    re.compile(r"\.(?:replace|replaceAll)\(\s*['\"][đĐ]['\"]\s*,\s*['\"][dD]['\"]\s*\)"),
    re.compile(r"\\u011[01]", re.IGNORECASE),
)

JSON_PLACEHOLDER_RE = re.compile(r"\{\{\s*([^}\s,]+)(?:,[^}]*)?\s*\}\}")
JAVA_PLACEHOLDER_RE = re.compile(r"\{(\d+)(?:,[^}]*)?\}")


def flatten_json_leaves(
    node: Any, prefix: str = ""
) -> tuple[dict[str, Any], list[str]]:
    """Flatten nested JSON objects and arrays into dotted leaf keys."""
    leaves: dict[str, Any] = {}
    errors: list[str] = []
    if isinstance(node, dict):
        for key, value in node.items():
            full_key = f"{prefix}.{key}" if prefix else str(key)
            if isinstance(value, (dict, list)):
                sub_leaves, sub_errors = flatten_json_leaves(value, full_key)
                leaves.update(sub_leaves)
                errors.extend(sub_errors)
            else:
                leaves[full_key] = value
    elif isinstance(node, list):
        if not node:
            errors.append(f"Array at '{prefix}' must not be empty")
        for idx, value in enumerate(node):
            full_key = f"{prefix}[{idx}]"
            if isinstance(value, (dict, list)):
                sub_leaves, sub_errors = flatten_json_leaves(value, full_key)
                leaves.update(sub_leaves)
                errors.extend(sub_errors)
            else:
                leaves[full_key] = value
    else:
        errors.append(f"Root JSON value must be an object, got {type(node).__name__}")
    return leaves, errors


def check_json_locale_pair(
    repo_root: Path, vi_rel: str, en_rel: str
) -> dict[str, Any]:
    vi_path = repo_root / vi_rel
    en_path = repo_root / en_rel
    parse_errors: list[str] = []

    def load_file(rel: str, path: Path) -> dict[str, Any]:
        if not path.exists():
            parse_errors.append(f"Missing locale file: {rel}")
            return {}
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            parse_errors.append(f"Invalid JSON/UTF-8 in {rel}: {exc}")
            return {}
        leaves, shape_errors = flatten_json_leaves(data)
        for err in shape_errors:
            parse_errors.append(f"{rel}: {err}")
        return leaves

    vi_leaves = load_file(vi_rel, vi_path)
    en_leaves = load_file(en_rel, en_path)

    vi_keys = set(vi_leaves)
    en_keys = set(en_leaves)
    missing_in_en = sorted(vi_keys - en_keys)
    missing_in_vi = sorted(en_keys - vi_keys)

    empty_values: list[dict[str, str]] = []
    for lang, rel, leaves in (("vi", vi_rel, vi_leaves), ("en", en_rel, en_leaves)):
        for key in sorted(leaves):
            val = leaves[key]
            if not isinstance(val, str) or not val.strip():
                empty_values.append({"locale": lang, "file": rel, "key": key})

    placeholder_mismatches: list[dict[str, Any]] = []
    for key in sorted(vi_keys & en_keys):
        v_vi = vi_leaves[key]
        v_en = en_leaves[key]
        if not isinstance(v_vi, str) or not isinstance(v_en, str):
            continue
        ph_vi = sorted(set(JSON_PLACEHOLDER_RE.findall(v_vi)))
        ph_en = sorted(set(JSON_PLACEHOLDER_RE.findall(v_en)))
        if ph_vi != ph_en:
            placeholder_mismatches.append(
                {"key": key, "vi_placeholders": ph_vi, "en_placeholders": ph_en}
            )

    ok = (
        not parse_errors
        and not missing_in_en
        and not missing_in_vi
        and not empty_values
        and not placeholder_mismatches
    )
    return {
        "ok": ok,
        "vi_file": vi_rel,
        "en_file": en_rel,
        "vi_count": len(vi_leaves),
        "en_count": len(en_leaves),
        "missing_in_en": missing_in_en,
        "missing_in_vi": missing_in_vi,
        "empty_values": empty_values,
        "placeholder_mismatches": placeholder_mismatches,
        "parse_errors": parse_errors,
    }


def unescape_properties_text(raw: str, context: str) -> tuple[str, list[str]]:
    """Decode Java .properties escape sequences cleanly."""
    out: list[str] = []
    errors: list[str] = []
    i = 0
    n = len(raw)
    mapping = {"n": "\n", "r": "\r", "t": "\t", "f": "\f"}
    while i < n:
        ch = raw[i]
        if ch == "\\" and i + 1 < n:
            nxt = raw[i + 1]
            if nxt == "u":
                if i + 5 < n:
                    hex_part = raw[i + 2 : i + 6]
                    try:
                        out.append(chr(int(hex_part, 16)))
                        i += 6
                        continue
                    except ValueError:
                        errors.append(f"{context}: invalid \\uXXXX escape '\\u{hex_part}'")
                else:
                    errors.append(f"{context}: truncated \\uXXXX escape")
            out.append(mapping.get(nxt, nxt))
            i += 2
        else:
            out.append(ch)
            i += 1
    return "".join(out), errors


def parse_properties_file(path: Path, rel: str) -> tuple[dict[str, str], list[str]]:
    """Parse a UTF-8 Java .properties file with backslash continuation support."""
    if not path.exists():
        return {}, [f"Missing properties file: {rel}"]
    try:
        content = path.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        return {}, [f"Invalid UTF-8 in {rel}: {exc}"]

    logical_lines: list[tuple[int, str]] = []
    buf: list[str] = []
    continuing = False
    start_line = 0

    for idx, line in enumerate(content.splitlines(), 1):
        if continuing:
            chunk = line.lstrip(" \t\f")
        else:
            stripped = line.lstrip(" \t\f")
            if not stripped or stripped[0] in "#!":
                continue
            start_line = idx
            chunk = stripped

        backslashes = 0
        pos = len(chunk) - 1
        while pos >= 0 and chunk[pos] == "\\":
            backslashes += 1
            pos -= 1

        if backslashes % 2 == 1:
            buf.append(chunk[:-1])
            continuing = True
        else:
            buf.append(chunk)
            logical_lines.append((start_line, "".join(buf)))
            buf = []
            continuing = False

    if continuing:
        logical_lines.append((start_line, "".join(buf)))

    entries: dict[str, str] = {}
    errors: list[str] = []

    for line_no, entry in logical_lines:
        i = 0
        n = len(entry)
        key_end = n
        sep_pos: int | None = None
        while i < n:
            ch = entry[i]
            if ch == "\\":
                i += 2
                continue
            if ch in "=: \t\f":
                key_end = i
                sep_pos = i
                break
            i += 1

        raw_key = entry[:key_end]
        if sep_pos is None:
            raw_val = ""
        else:
            j = sep_pos
            if entry[j] in " \t\f":
                while j < n and entry[j] in " \t\f":
                    j += 1
                if j < n and entry[j] in "=:":
                    j += 1
            else:
                j += 1
            while j < n and entry[j] in " \t\f":
                j += 1
            raw_val = entry[j:]

        key, key_errs = unescape_properties_text(raw_key, f"{rel}:{line_no}")
        val, val_errs = unescape_properties_text(raw_val, f"{rel}:{line_no}")
        errors.extend(key_errs)
        errors.extend(val_errs)
        if key in entries:
            errors.append(f"{rel}:{line_no}: duplicate property key '{key}'")
        entries[key] = val

    return entries, errors


def has_unescaped_apostrophe(value: str) -> bool:
    """Return True if value has any single apostrophe not doubled as ''."""
    i = 0
    n = len(value)
    while i < n:
        if value[i] == "'":
            if i + 1 < n and value[i + 1] == "'":
                i += 2
            else:
                return True
        else:
            i += 1
    return False


def check_backend_properties(repo_root: Path) -> dict[str, Any]:
    bundles: dict[str, dict[str, str]] = {}
    parse_errors: list[str] = []

    for rel in BACKEND_BUNDLES:
        entries, errs = parse_properties_file(repo_root / rel, rel)
        bundles[rel] = entries
        parse_errors.extend(errs)

    all_keys: set[str] = set()
    for entries in bundles.values():
        all_keys.update(entries.keys())

    missing_keys: dict[str, list[str]] = {}
    for rel, entries in bundles.items():
        missing = sorted(all_keys - set(entries.keys()))
        if missing:
            missing_keys[rel] = missing

    empty_values: list[dict[str, str]] = []
    unescaped_apostrophes: list[dict[str, str]] = []
    for rel, entries in bundles.items():
        for key in sorted(entries):
            val = entries[key]
            if not val.strip():
                empty_values.append({"file": rel, "key": key})
            if JAVA_PLACEHOLDER_RE.search(val) and has_unescaped_apostrophe(val):
                unescaped_apostrophes.append({"file": rel, "key": key, "value": val})

    common_keys = set.intersection(*(set(entries.keys()) for entries in bundles.values())) if bundles else set()
    placeholder_mismatches: list[dict[str, Any]] = []
    for key in sorted(common_keys):
        per_file = {
            rel: sorted({int(idx) for idx in JAVA_PLACEHOLDER_RE.findall(bundles[rel][key])})
            for rel in BACKEND_BUNDLES
        }
        unique_shapes = {tuple(indices) for indices in per_file.values()}
        if len(unique_shapes) > 1:
            placeholder_mismatches.append({"key": key, "placeholders_by_file": per_file})

    ok = (
        not parse_errors
        and not missing_keys
        and not empty_values
        and not placeholder_mismatches
        and not unescaped_apostrophes
    )
    return {
        "ok": ok,
        "counts": {rel: len(entries) for rel, entries in bundles.items()},
        "missing_keys": missing_keys,
        "empty_values": empty_values,
        "placeholder_mismatches": placeholder_mismatches,
        "unescaped_apostrophes": unescaped_apostrophes,
        "parse_errors": parse_errors,
    }


def resolve_git_common_dir(repo_root: Path) -> Path:
    try:
        proc = subprocess.run(
            ["git", "-C", str(repo_root), "rev-parse", "--git-common-dir"],
            capture_output=True,
            text=True,
            check=True,
        )
        raw = proc.stdout.strip()
        if raw:
            common = Path(raw)
            if not common.is_absolute():
                common = repo_root / common
            return common.resolve()
    except (OSError, subprocess.CalledProcessError):
        pass
    return (repo_root / ".git").resolve()


def load_codex_claims(repo_root: Path) -> tuple[str | None, list[str]]:
    state_path = resolve_git_common_dir(repo_root) / "arena-agent-sync" / "state.json"
    if not state_path.exists():
        return None, []
    try:
        state = json.loads(state_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError):
        return None, []
    agents = state.get("agents")
    if not isinstance(agents, dict):
        return None, []
    codex = agents.get("codex")
    if not isinstance(codex, dict):
        return None, []
    claim_state = codex.get("state")
    if claim_state not in ACTIVE_CLAIM_STATES:
        return claim_state if isinstance(claim_state, str) else None, []
    raw_scopes = codex.get("scopes", [])
    scopes = [s.rstrip("/") for s in raw_scopes if isinstance(s, str) and s.strip()]
    return claim_state, scopes


def is_claimed_by_codex(rel_posix: str, codex_scopes: list[str]) -> bool:
    file_cf = rel_posix.casefold()
    for scope in codex_scopes:
        scope_cf = scope.casefold()
        if file_cf == scope_cf or file_cf.startswith(scope_cf + "/"):
            return True
    return False


def iter_scan_targets(repo_root: Path) -> list[tuple[str, str, Path]]:
    """Return sorted (surface, repo_relative_posix, abs_path) tuples."""
    targets: list[tuple[str, str, Path]] = []

    web_root = repo_root / "frontend"
    web_exts = {".ts", ".tsx", ".js", ".jsx", ".html"}
    if web_root.exists():
        for dirpath, dirnames, filenames in os.walk(web_root):
            cur = Path(dirpath)
            rel_dir = cur.relative_to(repo_root).as_posix()
            dirnames[:] = sorted(
                d
                for d in dirnames
                if d not in {"node_modules", "dist"}
                and not f"{rel_dir}/{d}".startswith("frontend/src/shared/i18n/locales")
            )
            for fname in sorted(filenames):
                p = cur / fname
                if p.suffix.lower() not in web_exts:
                    continue
                rel_posix = p.relative_to(repo_root).as_posix()
                if rel_posix.startswith("frontend/src/shared/i18n/locales/"):
                    continue
                targets.append(("web", rel_posix, p))

    mobile_root = repo_root / "mobile/src"
    mobile_exts = {".ts", ".tsx", ".js", ".jsx"}
    if mobile_root.exists():
        for dirpath, dirnames, filenames in os.walk(mobile_root):
            cur = Path(dirpath)
            rel_dir = cur.relative_to(repo_root).as_posix()
            dirnames[:] = sorted(
                d
                for d in dirnames
                if d != "node_modules"
                and not f"{rel_dir}/{d}".startswith("mobile/src/i18n/locales")
            )
            for fname in sorted(filenames):
                p = cur / fname
                if p.suffix.lower() not in mobile_exts:
                    continue
                rel_posix = p.relative_to(repo_root).as_posix()
                if rel_posix.startswith("mobile/src/i18n/locales/"):
                    continue
                targets.append(("mobile", rel_posix, p))

    java_root = repo_root / "src/main/java"
    if java_root.exists():
        for p in sorted(java_root.rglob("*.java")):
            if not p.is_file():
                continue
            rel_posix = p.relative_to(repo_root).as_posix()
            if rel_posix in ALLOWLISTED_BACKEND_FILES:
                continue
            targets.append(("backend_java", rel_posix, p))

    email_root = repo_root / "src/main/resources/templates/email"
    if email_root.exists():
        for p in sorted(email_root.rglob("*.html")):
            if not p.is_file():
                continue
            rel_posix = p.relative_to(repo_root).as_posix()
            targets.append(("email_template", rel_posix, p))

    return targets


def strip_normalization_helpers(line: str) -> str:
    cleaned = line
    for pat in NORMALIZATION_PATTERNS:
        cleaned = pat.sub("", cleaned)
    return cleaned


def scan_file_for_leaks(path: Path) -> list[dict[str, Any]]:
    """Scan a single source or HTML file for hardcoded Vietnamese strings."""
    try:
        lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError as exc:
        return [{"line": 0, "kind": "read_error", "match": "", "text": str(exc)}]

    hits: list[dict[str, Any]] = []
    block_end_token: str | None = None

    for line_no, raw_line in enumerate(lines, 1):
        stripped = raw_line.strip()
        if not stripped:
            continue

        # Multi-line block comment continuation (started with /*, {*, or <!--).
        if block_end_token is not None:
            if block_end_token in stripped:
                block_end_token = None
            continue

        if stripped.startswith("//") or stripped.startswith("*"):
            continue
        if stripped.startswith("{/*"):
            if "*/}" not in stripped[3:]:
                block_end_token = "*/}"
            continue
        if stripped.startswith("/*"):
            if "*/" not in stripped[2:]:
                block_end_token = "*/"
            continue
        if stripped.startswith("<!--"):
            if "-->" not in stripped[4:]:
                block_end_token = "-->"
            continue

        cleaned = strip_normalization_helpers(raw_line)
        diacritic_match = VN_DIACRITIC_RE.search(cleaned)
        if diacritic_match:
            hits.append(
                {
                    "line": line_no,
                    "kind": "diacritic",
                    "match": diacritic_match.group(0),
                    "text": stripped[:160],
                }
            )
            continue

        unaccented_match = UNACCENTED_VN_RE.search(cleaned)
        if unaccented_match:
            hits.append(
                {
                    "line": line_no,
                    "kind": "unaccented_phrase",
                    "match": unaccented_match.group(0),
                    "text": stripped[:160],
                }
            )

    return hits


def run_checks(repo_root: Path, include_claimed: bool = False) -> dict[str, Any]:
    web_parity = check_json_locale_pair(repo_root, *WEB_LOCALES)
    mobile_parity = check_json_locale_pair(repo_root, *MOBILE_LOCALES)
    backend_parity = check_backend_properties(repo_root)
    parity_ok = web_parity["ok"] and mobile_parity["ok"] and backend_parity["ok"]

    codex_state, codex_scopes = load_codex_claims(repo_root)
    targets = iter_scan_targets(repo_root)

    unclaimed: list[dict[str, Any]] = []
    deferred_codex: list[dict[str, Any]] = []
    unclaimed_line_count = 0
    deferred_line_count = 0

    for surface, rel_posix, abs_path in targets:
        hits = scan_file_for_leaks(abs_path)
        if not hits:
            continue
        claimed = codex_state in ACTIVE_CLAIM_STATES and is_claimed_by_codex(
            rel_posix, codex_scopes
        )
        if claimed and not include_claimed:
            deferred_codex.append(
                {
                    "file": rel_posix,
                    "surface": surface,
                    "tag": "DEFERRED_CODEX_CLAIM",
                    "hits": hits,
                }
            )
            deferred_line_count += len(hits)
        else:
            entry: dict[str, Any] = {
                "file": rel_posix,
                "surface": surface,
                "hits": hits,
            }
            if claimed:
                entry["tag"] = "CLAIMED_CODEX_INCLUDED"
            unclaimed.append(entry)
            unclaimed_line_count += len(hits)

    leaks_ok = len(unclaimed) == 0
    overall_ok = parity_ok and leaks_ok

    return {
        "ok": overall_ok,
        "include_claimed": include_claimed,
        "parity": {
            "ok": parity_ok,
            "web": web_parity,
            "mobile": mobile_parity,
            "backend": backend_parity,
        },
        "leaks": {
            "ok": leaks_ok,
            "scanned_files": len(targets),
            "unclaimed_file_count": len(unclaimed),
            "unclaimed_line_count": unclaimed_line_count,
            "deferred_codex_file_count": len(deferred_codex),
            "deferred_codex_line_count": deferred_line_count,
            "codex_active_state": codex_state,
            "codex_claimed_scopes": codex_scopes,
            "unclaimed": unclaimed,
            "deferred_codex_claims": deferred_codex,
        },
    }


def format_text_report(report: dict[str, Any]) -> str:
    lines: list[str] = []
    parity = report["parity"]
    leaks = report["leaks"]

    lines.append("=== ArenaPulse i18n Parity & Leak Check ===")
    lines.append("")
    lines.append("[1] Locale Key Parity & Placeholder Checks")

    for label, section in (("Web", parity["web"]), ("Mobile", parity["mobile"])):
        status = "PASS" if section["ok"] else "FAIL"
        lines.append(
            f"  [{status}] {label}: vi={section['vi_count']} keys, en={section['en_count']} keys"
        )
        for err in section["parse_errors"]:
            lines.append(f"    - parse_error: {err}")
        if section["missing_in_en"]:
            lines.append(
                f"    - missing_in_en ({len(section['missing_in_en'])}): "
                + ", ".join(section["missing_in_en"][:20])
            )
        if section["missing_in_vi"]:
            lines.append(
                f"    - missing_in_vi ({len(section['missing_in_vi'])}): "
                + ", ".join(section["missing_in_vi"][:20])
            )
        for empty in section["empty_values"][:20]:
            lines.append(f"    - empty_value: {empty['file']} -> {empty['key']}")
        for mm in section["placeholder_mismatches"][:20]:
            lines.append(
                f"    - placeholder_mismatch: {mm['key']} "
                f"(vi={mm['vi_placeholders']} vs en={mm['en_placeholders']})"
            )

    backend = parity["backend"]
    b_status = "PASS" if backend["ok"] else "FAIL"
    counts_str = ", ".join(f"{Path(k).name}={v}" for k, v in backend["counts"].items())
    lines.append(f"  [{b_status}] Backend: {counts_str}")
    for err in backend["parse_errors"]:
        lines.append(f"    - parse_error: {err}")
    for rel, missing in backend["missing_keys"].items():
        lines.append(
            f"    - missing_keys in {rel} ({len(missing)}): " + ", ".join(missing[:20])
        )
    for empty in backend["empty_values"][:20]:
        lines.append(f"    - empty_value: {empty['file']} -> {empty['key']}")
    for mm in backend["placeholder_mismatches"][:20]:
        lines.append(
            f"    - placeholder_mismatch: {mm['key']} -> {mm['placeholders_by_file']}"
        )
    for ap in backend["unescaped_apostrophes"][:20]:
        lines.append(
            f"    - unescaped_apostrophe: {ap['file']} -> {ap['key']} = {ap['value']!r}"
        )

    lines.append("")
    lines.append("[2] Hardcoded Vietnamese String Leak Scan")
    l_status = "PASS" if leaks["ok"] else "FAIL"
    lines.append(
        f"  [{l_status}] Scanned {leaks['scanned_files']} files | "
        f"unclaimed leaks: {leaks['unclaimed_file_count']} files ({leaks['unclaimed_line_count']} lines) | "
        f"[DEFERRED_CODEX_CLAIM]: {leaks['deferred_codex_file_count']} files ({leaks['deferred_codex_line_count']} lines)"
    )

    if leaks["unclaimed"]:
        lines.append("")
        lines.append("  Unclaimed Leaks:")
        for entry in leaks["unclaimed"]:
            tag = f" [{entry['tag']}]" if "tag" in entry else ""
            lines.append(
                f"    - {entry['file']} ({entry['surface']}, {len(entry['hits'])} hits){tag}"
            )
            for hit in entry["hits"][:10]:
                lines.append(
                    f"      L{hit['line']} [{hit['kind']}:{hit['match']}]: {hit['text']}"
                )
            if len(entry["hits"]) > 10:
                lines.append(f"      ... +{len(entry['hits']) - 10} more line(s)")

    if leaks["deferred_codex_claims"]:
        lines.append("")
        lines.append("  Deferred Codex Claims (non-failing without --include-claimed):")
        for entry in leaks["deferred_codex_claims"]:
            lines.append(
                f"    - [DEFERRED_CODEX_CLAIM] {entry['file']} "
                f"({entry['surface']}, {len(entry['hits'])} hits)"
            )
            for hit in entry["hits"][:10]:
                lines.append(
                    f"      L{hit['line']} [{hit['kind']}:{hit['match']}]: {hit['text']}"
                )
            if len(entry["hits"]) > 10:
                lines.append(f"      ... +{len(entry['hits']) - 10} more line(s)")

    lines.append("")
    final = "PASS" if report["ok"] else "FAIL"
    lines.append(f"Result: {final} (include_claimed={report['include_claimed']})")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Verify ArenaPulse locale key parity, MessageFormat apostrophes, and zero hardcoded Vietnamese leaks."
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Output structured JSON report.",
    )
    parser.add_argument(
        "--include-claimed",
        action="store_true",
        help="Fail on leaks inside active codex-claimed files instead of deferring them.",
    )
    args = parser.parse_args(argv)

    report = run_checks(REPO_ROOT, include_claimed=args.include_claimed)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(format_text_report(report))

    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
