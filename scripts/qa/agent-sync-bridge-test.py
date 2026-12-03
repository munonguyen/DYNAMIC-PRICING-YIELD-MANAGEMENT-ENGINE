#!/usr/bin/env python3
"""Bridge lifecycle checks on disposable Git repos and fake CLIs; no live agents."""

import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[1] / "agent-sync-bridge.py"
spec = importlib.util.spec_from_file_location("bridge", SCRIPT)
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)


class BridgeTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="arena-bridge-test-")
        self.root = Path(self.temporary.name)
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)
        self.env = {**os.environ}
        self.env.pop("CODEX_THREAD_ID", None)
        self.agy = self.root / "fake-agy"
        self.agy.write_text(f"#!{sys.executable}\n" + '''import json, sys, time
message = sys.argv[sys.argv.index('--print') + 1]
print(json.dumps({'event':'init','conversation_id':'test-peer'}), flush=True)
if 'DELAY' in message:
    time.sleep(2)
result = {'conversation_id':'test-peer','status':'SUCCESS','response':'REVIEW_DONE'}
if 'DENIED' in message:
    result.update(response='', denied_actions=[{'action':'command','display_name':'Bash'}])
elif 'EMPTY' in message:
    result['response'] = ''
elif 'FAILED' in message:
    result.update(status='ERROR', response='CLI failure', error='fixture error')
print(json.dumps({'event':'result','result':result}), flush=True)
''')
        self.agy.chmod(0o700)
        self.call("configure", "--codex-thread", "test-thread", "--codex-bin", sys.executable,
                  "--antigravity-conversation", "test-peer", "--agy-bin", str(self.agy))

    def tearDown(self):
        # Every background test reads its terminal state before deleting its repo.
        self.temporary.cleanup()

    def call(self, *args, expected=0):
        result = subprocess.run([sys.executable, str(SCRIPT), "--repo", str(self.root), *args],
                                capture_output=True, text=True, env=self.env, timeout=15)
        self.assertEqual(result.returncode, expected, result.stdout + result.stderr)
        return json.loads(result.stdout) if result.stdout else result.stderr

    def finish(self, run_id):
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            result = self.call("result", "--run-id", run_id)
            if result["state"] not in bridge.RUNNING:
                return result
            time.sleep(0.05)
        self.fail("Worker did not finish")

    def test_detached_overlap_and_duplicate_rejection(self):
        before = time.monotonic()
        run = self.call("start", "--message", "DELAY")
        self.assertLess(time.monotonic() - before, 1.5, "start waited for the agent")
        self.assertIn(self.call("result", "--run-id", run["run_id"])["state"], bridge.RUNNING)
        # Coordinator work is possible while the separate agent process is alive.
        (self.root / "coordinator-work.txt").write_text("independent Codex work")
        self.call("start", "--message", "second prompt", expected=1)
        self.call("send", "--from", "codex", "--message", "overlap", expected=1)
        result = self.finish(run["run_id"])
        self.assertEqual(result["state"], "completed")
        self.assertEqual(result["receipt"]["response"], "REVIEW_DONE")
        self.assertTrue(Path(result["events_path"]).read_text())
        self.assertEqual(self.call("runs")[0]["run_id"], run["run_id"])
        self.assertEqual(self.call("log")[0]["run_id"], run["run_id"])
        self.call("_worker", "--run-id", run["run_id"], expected=1)
        self.assertEqual(len(self.call("log")), 1, "Completed work must not run twice")

    def test_headless_denial_is_blocked_despite_exit_zero(self):
        sync = self.call("send", "--from", "codex", "--message", "DENIED", expected=2)
        self.assertEqual(sync["state"], "blocked")
        self.assertEqual(sync["terminal_status"], "SUCCESS")
        run = self.call("start", "--message", "DENIED")
        self.assertEqual(self.finish(run["run_id"])["state"], "blocked")

    def test_empty_and_error_results_are_failures(self):
        for prompt in ("EMPTY", "FAILED"):
            with self.subTest(prompt=prompt):
                r = self.call("send", "--from", "codex", "--message", prompt, expected=2)
                self.assertEqual(r["state"], "failed")

    def test_configure_keeps_known_binaries_and_rejects_missing_binary(self):
        r = self.call("configure", "--codex-thread", "new-thread", "--antigravity-conversation", "test-peer")
        self.assertEqual(r["peers"]["antigravity"]["binary"], str(self.agy))
        self.call("configure", "--codex-thread", "x", "--antigravity-conversation", "test-peer",
                  "--agy-bin", str(self.root / "missing"), expected=1)
        self.assertEqual(self.call("show")["peers"]["codex"]["thread_id"], "new-thread")

    def test_stale_thread_and_path_traversal_are_rejected(self):
        self.env["CODEX_THREAD_ID"] = "another-thread"
        self.call("start", "--message", "review", expected=1)
        self.call("result", "--run-id", "../../peers.json", expected=1)

    def test_exited_worker_is_not_reported_running(self):
        run_id = "00000000-0000-4000-8000-000000000001"
        path = self.root / ".git" / "arena-agent-sync" / "runs" / run_id
        path.mkdir(parents=True)
        (path / "run.json").write_text(json.dumps({"run_id": run_id, "state": "running", "created_at": "fixture"}))
        self.assertEqual(self.call("result", "--run-id", run_id)["state"], "interrupted")
        self.assertEqual(self.call("runs")[0]["state"], "interrupted")

    def test_zombie_and_reused_pid_are_not_our_live_worker(self):
        child = subprocess.Popen([sys.executable, "-c", "pass"])
        try:
            time.sleep(0.2)
            self.assertFalse(bridge.process_alive(child.pid))
        finally:
            child.wait(timeout=5)
        self.assertFalse(bridge.process_alive(os.getpid(), "another-run"))

    def test_inaccessible_pid_is_conservatively_live(self):
        with patch.object(bridge.os, "kill", side_effect=PermissionError):
            self.assertTrue(bridge.process_alive(12345))

    def test_queued_worker_has_priority_over_synchronous_send(self):
        run_id = "00000000-0000-4000-8000-000000000002"
        directory = self.root / ".git" / "arena-agent-sync"
        path = directory / "runs" / run_id
        path.mkdir(parents=True)
        record = {"run_id": run_id, "state": "queued", "worker_pid": os.getpid(),
                  "config": self.call("show")["peers"]}
        bridge.atomic_write(path / "run.json", record)
        with patch.object(bridge, "process_alive", return_value=True):
            with self.assertRaisesRegex(ValueError, "already has run"):
                bridge.assert_conversation_idle(directory, record["config"])

    def test_worker_keeps_response_when_audit_log_fails(self):
        directory = self.root / ".git" / "arena-agent-sync"
        run_id = "00000000-0000-4000-8000-000000000003"
        path = directory / "runs" / run_id
        path.mkdir(parents=True)
        record = {"run_id": run_id, "state": "queued", "worker_pid": os.getpid(),
                  "config": self.call("show")["peers"], "message": "review", "mode": "plan", "timeout": 10}
        bridge.atomic_write(path / "run.json", record)
        with patch.object(bridge, "append_message", side_effect=OSError("audit unavailable")):
            bridge.worker(bridge.argparse.Namespace(repo=str(self.root), run_id=run_id))
        stored = json.loads((path / "run.json").read_text())
        self.assertEqual(stored["state"], "completed")
        self.assertEqual(stored["receipt"]["response"], "REVIEW_DONE")
        self.assertEqual(stored["audit_warning"], "audit unavailable")


if __name__ == "__main__":
    unittest.main(verbosity=2)
