#!/usr/bin/env python3
"""Local Codex/Antigravity task handoffs, shared by this repo's Git worktrees."""

import argparse
import contextlib
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from datetime import datetime
from zoneinfo import ZoneInfo


AGENTS = ("codex", "antigravity")
ACTIVE = ("working", "blocked", "review")


def git(root, *args):
    result = subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True, check=True
    )
    return result.stdout.rstrip("\n")


def now():
    return datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).isoformat(timespec="seconds")


def scope_path(root, value):
    if not value.strip() or any(char in value for char in "*?[]"):
        raise ValueError("Scope must be a literal repository-relative file or directory.")
    path = Path(value)
    if path.is_absolute() or ".." in path.parts:
        raise ValueError("Scope must stay inside the repository.")
    resolved = (root / path).resolve()
    if not resolved.is_relative_to(root):
        raise ValueError("Scope must not resolve outside the repository.")
    relative = resolved.relative_to(root).as_posix()
    if relative == "." or ".git" in Path(relative).parts:
        raise ValueError("Claim specific source paths, not the whole repository or .git.")
    return relative


def overlaps(left, right):
    # Conservatively treat case variants as the same path, including on macOS.
    left, right = left.casefold(), right.casefold()
    return left == right or left.startswith(right + "/") or right.startswith(left + "/")


def read_state(path):
    if not path.exists():
        return {"version": 1, "agents": {}}
    state = json.loads(path.read_text(encoding="utf-8"))
    if state.get("version") != 1 or not isinstance(state.get("agents"), dict):
        raise ValueError("Unsupported coordination state; preserve it for inspection.")
    return state


def write_state(path, state):
    # Keep one stable lock file; replace only the data file so readers see complete JSON.
    fd, temporary = tempfile.mkstemp(prefix="state-", suffix=".json", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as output:
            json.dump(state, output, ensure_ascii=False, indent=2)
            output.write("\n")
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


@contextlib.contextmanager
def locked_state(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with (path.parent / "state.lock").open("a", encoding="utf-8") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            yield read_state(path)
        finally:
            fcntl.flock(lock, fcntl.LOCK_UN)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default=".", help="Any directory in the target worktree")
    commands = parser.add_subparsers(dest="command", required=True)
    status = commands.add_parser("status", help="Read local Git state and both handoffs")
    status.add_argument("--json", action="store_true", help="Print structured output")
    claim = commands.add_parser("claim", help="Reserve literal source paths for one task")
    claim.add_argument("--agent", choices=AGENTS, required=True)
    claim.add_argument("--task", required=True)
    claim.add_argument("--scope", action="append", required=True)
    claim.add_argument("--next", required=True)
    update = commands.add_parser("update", help="Update progress, next step and evidence")
    update.add_argument("--agent", choices=AGENTS, required=True)
    update.add_argument("--state", choices=ACTIVE, default="working")
    update.add_argument("--progress", required=True)
    update.add_argument("--next", required=True)
    update.add_argument("--evidence", action="append", default=[])
    release = commands.add_parser("release", help="Complete a task and free its paths")
    release.add_argument("--agent", choices=AGENTS, required=True)
    release.add_argument("--summary", required=True)
    release.add_argument("--evidence", action="append", default=[])
    args = parser.parse_args()
    root = Path(git(Path(args.repo).resolve(), "rev-parse", "--show-toplevel")).resolve()
    common = Path(git(root, "rev-parse", "--git-common-dir"))
    if not common.is_absolute():
        common = root / common
    path = common.resolve() / "arena-agent-sync" / "state.json"

    if args.command == "status":
        result = {
            "observed_at": now(),
            "worktree": str(root),
            "branch": git(root, "branch", "--show-current") or "(detached)",
            "head": git(root, "rev-parse", "HEAD"),
            "git_status": git(root, "status", "--short", "--untracked-files=normal").splitlines(),
            "worktrees": git(root, "worktree", "list", "--porcelain"),
            "state_file": str(path),
            "coordination": read_state(path),
        }
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            print(f"{result['observed_at']} | {root}")
            print(f"Git: {result['branch']} @ {result['head'][:12]}")
            for agent in AGENTS:
                record = result["coordination"]["agents"].get(agent)
                if not record:
                    print(f"\n{agent}: NO REGISTERED TASK (activity unknown)")
                    continue
                print(f"\n{agent}: {record['state']} | {record['task']}")
                for label in ("scopes", "worktree", "base_head", "updated_at", "progress", "next", "evidence"):
                    print(f"  {label}: {record.get(label, '')}")
            print("\nCurrent worktree changes (ownership is not inferred):")
            print("\n".join(result["git_status"]) or "(clean)")
            print(f"\nShared local state: {path}")
        return

    with locked_state(path) as state:
        records = state["agents"]
        previous = records.get(args.agent)
        if args.command == "claim":
            if previous and previous["state"] in ACTIVE:
                raise ValueError("This agent already has an active task. Update or release it first.")
            scopes = sorted({scope_path(root, item) for item in args.scope})
            for agent, record in records.items():
                if record["state"] in ACTIVE:
                    for requested in scopes:
                        for held in record["scopes"]:
                            if overlaps(requested, held):
                                raise ValueError(f"Scope conflict: {requested} overlaps {agent}'s {held}.")
            record = {
                "task": args.task,
                "state": "working",
                "scopes": scopes,
                "worktree": str(root),
                "base_head": git(root, "rev-parse", "HEAD"),
                "started_at": now(),
                "progress": "Task registered; implementation not yet reported.",
                "next": args.next,
                "evidence": [],
            }
        else:
            if not previous or previous["state"] not in ACTIVE:
                raise ValueError("No active task for this agent; claim its paths first.")
            record = dict(previous)
            if Path(record["worktree"]).resolve() != root:
                raise ValueError("Update this task from the worktree that originally claimed it.")
            record["evidence"] = record.get("evidence", []) + args.evidence
            if args.command == "update":
                record.update(state=args.state, progress=args.progress, next=args.next)
            else:
                record.update(state="done", progress=args.summary, next="", completed_at=now())
        record["updated_at"] = now()
        records[args.agent] = record
        write_state(path, state)
        print(json.dumps({"agent": args.agent, **record}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f"agent-sync: {error}", file=sys.stderr)
        sys.exit(1)
