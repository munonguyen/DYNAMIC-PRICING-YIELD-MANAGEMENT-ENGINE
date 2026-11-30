#!/usr/bin/env python3
"""Check Android build evidence. Play Console declarations remain a separate review."""

import argparse
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ANDROID = "{http://schemas.android.com/apk/res/android}"
VIEW = "android.intent.action.VIEW"
PACKAGE = "vn.arenapulse.app"
HOST = "arenapulse.online"
CALLBACK = "/auth/google/mobile.html"
ASSOCIATION = f"https://{HOST}/.well-known/assetlinks.json"
SHA256_FINGERPRINT = re.compile(r"(?:[0-9A-F]{2}:){31}[0-9A-F]{2}")
BLOCKED_PERMISSIONS = {
    "android.permission.SYSTEM_ALERT_WINDOW",
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.WRITE_EXTERNAL_STORAGE",
}
TRACKING_DEPENDENCIES = re.compile(
    r"com\.google\.firebase:firebase-analytics[\w-]*|"
    r"com\.google\.android\.gms:play-services-ads[\w-]*|"
    r"com\.facebook\.android:facebook-(?:android-sdk|core|app-events)[\w-]*|"
    r"com\.adjust[^:\s]*:[\w.-]+|com\.appsflyer[^:\s]*:[\w.-]+"
)


def flag(name, state, detail):
    return {"check": name, "status": state, "detail": detail}


def check_r8(android_dir, mapping):
    try:
        gradle = (android_dir / "app/build.gradle").read_text(encoding="utf-8")
    except OSError as exc:
        return flag("r8", "FAIL", str(exc))
    match = re.search(r"^        release \{([\s\S]*?)^        \}", gradle, re.MULTILINE)
    block = match[1] if match else ""
    statements = [line.split() for line in block.splitlines() if line.strip()]
    enabled = all([parts[1:] for parts in statements if parts[0] == setting] == [["true"]]
                  for setting in ("minifyEnabled", "shrinkResources"))
    if not enabled or "signingConfigs.debug" in block:
        return flag("r8", "FAIL", "Release must enable R8 and resource shrinking without a debug signing key.")
    if mapping is None:
        return flag("r8", "PENDING", "Release flags are enabled. Supply the R8 mapping produced by the release build.")
    if not mapping.is_file() or not mapping.stat().st_size:
        return flag("r8", "FAIL", "R8 mapping file is missing or empty.")
    return flag("r8", "PASS", "Release flags and generated R8 mapping are present.")


def check_manifest(path):
    if path is None:
        return flag("merged_manifest", "PENDING", "Supply the merged release manifest from Gradle.")
    try:
        root = ET.parse(path).getroot()
    except (OSError, ET.ParseError) as exc:
        return flag("merged_manifest", "FAIL", str(exc))

    app = root.find("application")
    if app is None or root.get("package") != PACKAGE:
        return flag("merged_manifest", "FAIL", "The manifest must belong to the ArenaPulse release package.")
    sdk = root.find("uses-sdk")
    target = sdk.get(ANDROID + "targetSdkVersion", "") if sdk is not None else ""
    if not target.isdecimal() or int(target) < 36:
        return flag("merged_manifest", "FAIL", f"Release target API below 36 or missing: {target!r}.")
    blocked = sorted(BLOCKED_PERMISSIONS & {
        child.get(ANDROID + "name") for child in root if child.tag.startswith("uses-permission")
    })
    if blocked:
        return flag("merged_manifest", "FAIL", "Release requests " + ", ".join(blocked))
    if app.get(ANDROID + "debuggable") == "true" or any(
            app.get(ANDROID + key) != "false" for key in ("allowBackup", "usesCleartextTraffic")):
        return flag("merged_manifest", "FAIL", "Release must disable debugging, backup and cleartext HTTP.")

    views = [intent for intent in app.findall(".//intent-filter")
             if any(a.get(ANDROID + "name") == VIEW for a in intent.findall("action"))]
    if not any(intent.get(ANDROID + "autoVerify") == "true" and any(
            d.get(ANDROID + "scheme") == "https" and d.get(ANDROID + "host") == HOST
            and d.get(ANDROID + "path") == CALLBACK for d in intent.findall("data")) for intent in views):
        return flag("merged_manifest", "FAIL", "The verified HTTPS callback is missing from release.")
    if any(d.get(ANDROID + "scheme") not in (None, "https")
           for intent in views for d in intent.findall("data")):
        return flag("merged_manifest", "FAIL", "Release contains a VIEW handler for a scheme other than HTTPS.")
    return flag("merged_manifest", "PASS", "API, blocked permissions, transport and HTTPS callback verified.")


def check_dependencies(report):
    if report is None:
        return flag("tracking_dependencies", "PENDING", "Supply the releaseRuntimeClasspath dependency report.")
    try:
        graph = report.read_text(encoding="utf-8")
    except OSError as exc:
        return flag("tracking_dependencies", "FAIL", str(exc))
    if (not re.search(r"(?m)^releaseRuntimeClasspath\b", graph) or "com.facebook.react:react-android:" not in graph
            or "FAILED" in graph or "BUILD SUCCESSFUL" not in graph):
        return flag("tracking_dependencies", "FAIL", "The releaseRuntimeClasspath report is missing or unresolved.")
    candidates = sorted(set(TRACKING_DEPENDENCIES.findall(graph)))
    if candidates:
        return flag("tracking_dependencies", "FAIL", "Review declared analytics or ads SDKs: " + ", ".join(candidates))
    return flag("tracking_dependencies", "PASS",
                "React Native is present. The release classpath contains none of the listed analytics or ads SDKs.")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def check_published_association(fingerprint):
    if fingerprint is not None:
        fingerprint = fingerprint.strip().upper()
        if not SHA256_FINGERPRINT.fullmatch(fingerprint):
            return flag("published_app_links", "FAIL", "Expected a colon-separated SHA-256 fingerprint.")
    try:
        with urllib.request.build_opener(NoRedirect()).open(ASSOCIATION, timeout=12) as response:
            if response.status != 200 or response.headers.get_content_type() != "application/json":
                return flag("published_app_links", "FAIL", "App Links needs an HTTP 200 JSON response without redirects.")
            statements = json.loads(response.read(65537))
    except (OSError, ValueError) as exc:
        return flag("published_app_links", "FAIL", f"{ASSOCIATION}: {exc}")
    if not isinstance(statements, list):
        return flag("published_app_links", "FAIL", "Expected a JSON array of Digital Asset Links statements.")
    published = set()
    for item in statements:
        if not isinstance(item, dict):
            continue
        target = item.get("target")
        relation = item.get("relation")
        if (not isinstance(target, dict) or target.get("namespace") != "android_app"
                or target.get("package_name") != PACKAGE or not isinstance(relation, list)
                or "delegate_permission/common.handle_all_urls" not in relation):
            continue
        fingerprints = target.get("sha256_cert_fingerprints")
        if isinstance(fingerprints, list):
            published.update(value for value in fingerprints if isinstance(value, str)
                             and SHA256_FINGERPRINT.fullmatch(value))
    if not published:
        return flag("published_app_links", "FAIL", "Published JSON does not authorize the ArenaPulse package.")
    if fingerprint is None:
        return flag("published_app_links", "PENDING", "JSON authorizes ArenaPulse. Supply the release signer to compare.")
    if fingerprint in published:
        return flag("published_app_links", "PASS", "Published JSON matches the supplied ArenaPulse release signer.")
    return flag("published_app_links", "FAIL", "Published JSON does not authorize the supplied release signer.")


def check_google_callback():
    url = f"https://{HOST}{CALLBACK}"
    try:
        with urllib.request.build_opener(NoRedirect()).open(url, timeout=12) as response:
            if (response.status == 200 and response.headers.get_content_type() == "text/html"
                    and "<title>Quay lại ArenaPulse</title>".encode() in response.read(65536)):
                return flag("google_callback", "PASS", "The public HTTPS callback page is reachable.")
    except OSError as exc:
        return flag("google_callback", "FAIL", f"{url}: {exc}")
    return flag("google_callback", "FAIL", f"{url} must serve the ArenaPulse callback page directly.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--android-dir", type=Path, required=True)
    parser.add_argument("--merged-manifest", type=Path)
    parser.add_argument("--runtime-dependencies", type=Path)
    parser.add_argument("--r8-mapping", type=Path)
    parser.add_argument("--certificate-sha256")
    args = parser.parse_args()

    checks = [
        check_r8(args.android_dir, args.r8_mapping),
        check_manifest(args.merged_manifest),
        check_dependencies(args.runtime_dependencies),
        check_published_association(args.certificate_sha256),
        check_google_callback(),
    ]
    print(json.dumps({"release_checks": checks, "play_console_review": "separate"}, indent=2))
    statuses = {check["status"] for check in checks}
    return 2 if "FAIL" in statuses else 3 if "PENDING" in statuses else 0


if __name__ == "__main__":
    sys.exit(main())
