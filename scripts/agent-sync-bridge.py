#!/usr/bin/env python3
"""Direct Codex <-> Antigravity message bridge for one local Git repository."""

import argparse
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import uuid
from datetime import datetime
from zoneinfo import ZoneInfo


ROOT_DEFAULT = Path(__file__).resolve().parents[1]
AGENTS = ("codex", "antigravity")
RUNNING = ("queued", "running")


def git(root, *args):
    result = subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True, check=True
    )
    return result.stdout.rstrip("\n")


def repo_paths(repo):
    root = Path(git(repo, "rev-parse", "--show-toplevel")).resolve()
    common = Path(git(root, "rev-parse", "--git-common-dir"))
    if not common.is_absolute():
        common = root / common
    directory = common.resolve() / "arena-agent-sync"
    return root, directory, directory / "peers.json", directory / "messages.jsonl"


def now():
    return datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).isoformat(timespec="seconds")


def default_binary(name, fallback):
    return os.environ.get(name) or shutil.which(fallback) or fallback


def read_json(path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def atomic_write(path, value, mode=0o600):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=path.name + ".", dir=path.parent)
    try:
        os.chmod(temporary, mode)
        with os.fdopen(fd, "w", encoding="utf-8") as output:
            json.dump(value, output, ensure_ascii=False, indent=2)
            output.write("\n")
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


@contextlib.contextmanager
def locked(directory):
    directory.mkdir(parents=True, exist_ok=True)
    with (directory / "bridge.lock").open("a", encoding="utf-8") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield
        fcntl.flock(lock, fcntl.LOCK_UN)


def append_message(path, record):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as output:
        fcntl.flock(output, fcntl.LOCK_EX)
        output.write(json.dumps(record, ensure_ascii=False) + "\n")
        output.flush()
        os.fsync(output.fileno())
        fcntl.flock(output, fcntl.LOCK_UN)


def configure(args):
    root, directory, config_path, _ = repo_paths(Path(args.repo).resolve())
    if not args.codex_thread or not args.antigravity_conversation:
        raise ValueError("configure requires both --codex-thread and --antigravity-conversation")
    previous = read_json(config_path, {})
    # A new thread must not replace known working binaries with shell PATH guesses.
    codex_bin = args.codex_bin or previous.get("codex", {}).get("binary") or default_binary("CODEX_BIN", "codex")
    agy_bin = args.agy_bin or previous.get("antigravity", {}).get("binary") or default_binary("AGY_BIN", "agy")
    for binary in (codex_bin, agy_bin):
        if not shutil.which(binary):
            raise ValueError(f"CLI is not executable: {binary}; supply its full path.")
    config = {
        "version": 1,
        "workspace": str(root),
        "codex": {
            "thread_id": args.codex_thread,
            "binary": codex_bin,
        },
        "antigravity": {
            "conversation_id": args.antigravity_conversation,
            "binary": agy_bin,
            "app_data_dir": args.app_data_dir,
        },
        "updated_at": now(),
    }
    with locked(directory):
        atomic_write(config_path, config)
    print(json.dumps({"config": str(config_path), "workspace": str(root), "peers": config}, ensure_ascii=False, indent=2))


def load_config(args):
    root, directory, config_path, messages_path = repo_paths(Path(args.repo).resolve())
    config = read_json(config_path, None)
    if not config or config.get("version") != 1:
        raise ValueError(f"No bridge config at {config_path}; run configure first.")
    return root, directory, config_path, messages_path, config


@contextlib.contextmanager
def conversation_lease(root, config):
    _, directory, _, _ = repo_paths(root)
    key = hashlib.sha256(config["antigravity"]["conversation_id"].encode()).hexdigest()[:24]
    directory.mkdir(parents=True, exist_ok=True)
    with (directory / f"conversation-{key}.lock").open("a") as lease:
        try:
            fcntl.flock(lease, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise RuntimeError("Antigravity conversation already has a bridge run; inspect runs/result first.") from error
        try:
            yield
        finally:
            fcntl.flock(lease, fcntl.LOCK_UN)


def send_to_antigravity(root, config, message, args, run_directory=None):
    peer = config["antigravity"]
    message_id = str(uuid.uuid4())
    prompt = (
        f"[AGENT SYNC message {message_id}; from Codex to Antigravity]\n"
        f"Workspace: {root}\n\n{message}\n\n"
        "Reply with a concise acknowledgment and the concrete status or result. "
        "If this requests code changes, follow the repository AGENTS.md ownership and claim rules."
    )
    command = [
        peer.get("binary") or default_binary("AGY_BIN", "agy"),
        f"--app_data_dir={peer.get('app_data_dir', 'antigravity')}",
        "--conversation", peer["conversation_id"],
        "--print", prompt,
        # NDJSON exposes the terminal result even when an older CLI emits a
        # sparse JSON envelope for a resumed conversation.
        "--output-format", "stream-json",
        "--print-timeout", f"{args.timeout}s",
        "--mode", args.mode,
    ]
    # Logs can be inspected while a detached worker is running. No shell expansion.
    if run_directory:
        with (run_directory / "events.jsonl").open("w", encoding="utf-8") as stdout, \
             (run_directory / "stderr.log").open("w", encoding="utf-8") as stderr:
            result = subprocess.run(command, cwd=root, stdout=stdout, stderr=stderr, text=True, timeout=args.timeout + 15)
        output = (run_directory / "events.jsonl").read_text(encoding="utf-8")
        diagnostic = (run_directory / "stderr.log").read_text(encoding="utf-8")
    else:
        result = subprocess.run(command, cwd=root, capture_output=True, text=True, timeout=args.timeout + 15)
        output, diagnostic = result.stdout, result.stderr
    if result.returncode != 0:
        raise RuntimeError(f"Antigravity bridge failed ({result.returncode}): {diagnostic.strip()}")
    events = []
    for line in output.splitlines():
        if not line.strip():
            continue
        try:
            events.append(json.loads(line))
        except json.JSONDecodeError as error:
            raise RuntimeError(f"Antigravity returned non-JSON output: {line[:500]}") from error
    terminal = next((event.get("result", {}) for event in reversed(events) if event.get("event") == "result"), None)
    if terminal is None:
        raise RuntimeError("Antigravity bridge returned no terminal result event.")
    response = terminal.get("response") or ""
    conversation_id = terminal.get("conversation_id", peer["conversation_id"])
    denied = terminal.get("denied_actions") or []
    status = terminal.get("status", "UNKNOWN")
    # Headless CLI may report SUCCESS/exit 0 after auto-denying a required tool.
    state = "blocked" if denied else "completed" if status == "SUCCESS" and response.strip() else "failed"
    return {
        "message_id": message_id, "at": now(), "from": "codex", "to": "antigravity",
        "message": message, "delivered": True, "conversation_id": conversation_id,
        "state": state, "terminal_status": status, "response": response,
        "denied_actions": denied,
        **({"error": terminal["error"]} if terminal.get("error") else
           {"error": "No successful nonempty response."} if state == "failed" else {}),
    }


def send_to_codex(root, config, message, args):
    peer = config["codex"]
    message_id = str(uuid.uuid4())
    prompt = (
        f"[AGENT SYNC message {message_id}; from Antigravity to Codex]\n"
        f"Workspace: {root}\n\n{message}\n\n"
        "Acknowledge this message in the active Codex turn. Follow AGENTS.md ownership and "
        "claim rules before editing files."
    )
    command = [
        peer.get("binary") or default_binary("CODEX_BIN", "codex"),
        "queue", "--thread", peer["thread_id"], "--message", prompt,
    ]
    if args.wake:
        command.append("--resume")
    result = subprocess.run(command, cwd=root, capture_output=True, text=True, timeout=args.timeout)
    if result.returncode != 0:
        raise RuntimeError(f"Codex bridge failed ({result.returncode}): {result.stderr.strip()}")
    warning = result.stderr.strip()
    return message_id, peer["thread_id"], result.stdout.strip(), warning


def send(args):
    if args.sender == args.recipient:
        raise ValueError("sender and recipient must be different")
    root, directory, _, messages_path, config = load_config(args)
    message_id = str(uuid.uuid4())
    if args.dry_run:
        print(json.dumps({
            "message_id": message_id,
            "from": args.sender,
            "to": args.recipient,
            "message": args.message,
            "delivered": False,
            "dry_run": True,
        }, ensure_ascii=False, indent=2))
        return
    if args.sender == "codex":
        # Reserve the conversation before releasing the dispatch lock, so a
        # synchronous prompt cannot jump ahead of a queued detached worker.
        with contextlib.ExitStack() as leases:
            with locked(directory):
                assert_conversation_idle(directory, config)
                leases.enter_context(conversation_lease(root, config))
            record = send_to_antigravity(root, config, args.message, args)
    else:
        bridge_id, thread_id, receipt, warning = send_to_codex(root, config, args.message, args)
        record = {
            "message_id": bridge_id, "at": now(), "from": "antigravity", "to": "codex",
            "message": args.message, "delivered": True, "thread_id": thread_id,
            "wake_requested": args.wake, "woken": args.wake and not warning, "receipt": receipt,
        }
        if warning:
            record["wake_warning"] = warning
    try:
        with locked(directory):
            append_message(messages_path, record)
    except OSError as error:
        # Sending has already happened; preserve the receipt and discourage retry.
        record["audit_warning"] = str(error)
    print(json.dumps(record, ensure_ascii=False, indent=2))
    return 0 if record.get("state", "completed") == "completed" else 2


def run_path(directory, run_id):
    # Never permit a CLI argument to read or overwrite an arbitrary file.
    try:
        if str(uuid.UUID(run_id)) != run_id:
            raise ValueError()
    except (ValueError, AttributeError) as error:
        raise ValueError("Run ID must be the UUID returned by start.") from error
    return directory / "runs" / run_id


def process_alive(pid, run_id=None):
    if not pid:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        # Existence is confirmed; keep the reservation rather than risk reuse.
        return True
    try:
        probe = subprocess.run(["ps", "-p", str(pid), "-o", "stat=,args="],
                               capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return True  # Conservatively retain the reservation if identity is unknown.
    if probe.returncode or not probe.stdout.strip():
        return False
    status, _, command = probe.stdout.strip().partition(" ")
    if status.startswith("Z"):
        return False
    return run_id is None or f"_worker --run-id {run_id}" in command


def inspect_run(path):
    record = read_json(path / "run.json", None)
    if record is None:
        raise ValueError(f"No run at {path}")
    record["worker_alive"] = process_alive(record.get("worker_pid"), record.get("run_id"))
    if record["state"] in RUNNING and not record["worker_alive"]:
        record["state"] = "interrupted"
        record["error"] = "Worker exited without a terminal result; inspect logs before retrying."
    record["events_path"] = str(path / "events.jsonl")
    record["stderr_path"] = str(path / "stderr.log")
    return record


def assert_conversation_idle(directory, config):
    for other in (directory / "runs").glob("*/run.json"):
        record = inspect_run(other.parent)
        if record["state"] in RUNNING and record["config"]["antigravity"]["conversation_id"] == config["antigravity"]["conversation_id"]:
            raise ValueError(f"Conversation already has run {record['run_id']}; inspect result before dispatching again.")


def start(args):
    root, directory, _, _, config = load_config(args)
    active_thread = os.environ.get("CODEX_THREAD_ID")
    if active_thread and active_thread != config["codex"]["thread_id"]:
        raise ValueError("Configured Codex thread differs from this turn; configure the intended peers first.")
    run_id = str(uuid.uuid4())
    path = run_path(directory, run_id)
    with locked(directory):
        assert_conversation_idle(directory, config)
        # Also reject a synchronous bridge send that is still using this conversation.
        with conversation_lease(root, config):
            path.mkdir(parents=True, mode=0o700)
            record = {
                "run_id": run_id, "state": "queued", "created_at": now(),
                "workspace": str(root), "config": config, "message": args.message,
                "mode": args.mode, "timeout": args.timeout,
            }
            atomic_write(path / "run.json", record)
            with (path / "worker.log").open("w", encoding="utf-8") as output:
                worker = subprocess.Popen(
                    [sys.executable, str(Path(__file__).resolve()), "--repo", str(root), "_worker", "--run-id", run_id],
                    cwd=root, stdin=subprocess.DEVNULL, stdout=output, stderr=output,
                    start_new_session=True,
                )
            record["worker_pid"] = worker.pid
            atomic_write(path / "run.json", record)
    print(json.dumps({"run_id": run_id, "state": "queued", "worker_pid": worker.pid,
                      "result_command": f"python3 scripts/agent-sync-bridge.py result --run-id {run_id}"}, ensure_ascii=False, indent=2))


def worker(args):
    root, directory, _, messages_path = repo_paths(Path(args.repo).resolve())
    path = run_path(directory, args.run_id)
    # Wait for start() to persist the child PID and release its lease.
    with locked(directory):
        record = read_json(path / "run.json", None)
        if not record or record.get("state") != "queued" or record.get("worker_pid") != os.getpid():
            raise ValueError("Worker may only execute its own queued run once.")
        record.update(state="running", started_at=now())
        atomic_write(path / "run.json", record)
    try:
        options = argparse.Namespace(mode=record["mode"], timeout=record["timeout"])
        with conversation_lease(root, record["config"]):
            receipt = send_to_antigravity(root, record["config"], record["message"], options, path)
        record.update(state=receipt["state"], receipt=receipt)
        try:
            append_message(messages_path, {**receipt, "run_id": args.run_id})
        except OSError as error:
            record["audit_warning"] = str(error)
    except (ValueError, OSError, RuntimeError, subprocess.SubprocessError) as error:
        record.update(state="failed", error=str(error))
    record["finished_at"] = now()
    with locked(directory):
        atomic_write(path / "run.json", record)


def runs(args):
    _, directory, _, _, _ = load_config(args)
    records = [inspect_run(p.parent) for p in (directory / "runs").glob("*/run.json")]
    records.sort(key=lambda r: r["created_at"], reverse=True)
    print(json.dumps([{k: r.get(k) for k in ("run_id", "state", "created_at", "worker_pid", "worker_alive")}
                      for r in records[:args.limit]], ensure_ascii=False, indent=2))


def result(args):
    _, directory, _, _, _ = load_config(args)
    record = inspect_run(run_path(directory, args.run_id))
    # Do not repeat the peer config and task prompt on every status read.
    record.pop("config", None)
    print(json.dumps(record, ensure_ascii=False, indent=2))


def show(args):
    root, _, path, _, config = load_config(args)
    print(json.dumps({"config": str(path), "workspace": str(root), "peers": config}, ensure_ascii=False, indent=2))


def log(args):
    _, _, _, path, _ = load_config(args)
    records = []
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                records.append(json.loads(line))
    if args.limit:
        records = records[-args.limit:]
    print(json.dumps(records, ensure_ascii=False, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default=str(ROOT_DEFAULT), help="Any directory in the target worktree")
    commands = parser.add_subparsers(dest="command", required=True)
    setup = commands.add_parser("configure", help="Save local peer IDs (never committed)")
    setup.add_argument("--codex-thread", default=os.environ.get("CODEX_THREAD_ID"))
    setup.add_argument("--antigravity-conversation", required=True)
    setup.add_argument("--codex-bin")
    setup.add_argument("--agy-bin")
    setup.add_argument("--app-data-dir", default="antigravity")
    show_parser = commands.add_parser("show", help="Show configured peer IDs and paths")
    send_parser = commands.add_parser("send", help="Deliver a message to the other live agent")
    send_parser.add_argument("--from", dest="sender", choices=AGENTS, required=True)
    send_parser.add_argument("--to", dest="recipient", choices=AGENTS)
    send_parser.add_argument("--message", required=True)
    send_parser.add_argument("--mode", choices=("plan", "accept-edits", "auto"), default="plan")
    send_parser.add_argument("--timeout", type=int, default=120)
    send_parser.add_argument("--wake", action=argparse.BooleanOptionalAction, default=True,
                             help="For Antigravity to Codex, resume the Codex thread after queueing")
    send_parser.add_argument("--dry-run", action="store_true")
    log_parser = commands.add_parser("log", help="Read direct bridge delivery receipts")
    log_parser.add_argument("--limit", type=int, default=20)
    start_parser = commands.add_parser("start", help="Start one detached Antigravity task while Codex continues working")
    start_parser.add_argument("--message", required=True)
    start_parser.add_argument("--mode", choices=("plan", "accept-edits", "auto"), default="plan")
    start_parser.add_argument("--timeout", type=int, default=900)
    runs_parser = commands.add_parser("runs", help="List detached run states; does not send a prompt")
    runs_parser.add_argument("--limit", type=int, default=20)
    result_parser = commands.add_parser("result", help="Read run state, captured response and log paths")
    result_parser.add_argument("--run-id", required=True)
    worker_parser = commands.add_parser("_worker", help=argparse.SUPPRESS)
    worker_parser.add_argument("--run-id", required=True)
    args = parser.parse_args()
    if args.command == "configure":
        configure(args)
    elif args.command == "show":
        show(args)
    elif args.command == "send":
        args.recipient = args.recipient or ("antigravity" if args.sender == "codex" else "codex")
        return send(args)
    elif args.command == "log":
        log(args)
    elif args.command == "start":
        start(args)
    elif args.command == "runs":
        runs(args)
    elif args.command == "result":
        result(args)
    elif args.command == "_worker":
        worker(args)


if __name__ == "__main__":
    try:
        sys.exit(main() or 0)
    except (ValueError, OSError, RuntimeError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
        print(f"agent-sync-bridge: {error}", file=sys.stderr)
        sys.exit(1)
