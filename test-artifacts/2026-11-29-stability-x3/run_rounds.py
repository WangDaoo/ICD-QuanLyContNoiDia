"""Chạy lặp toàn bộ bộ kiểm thử để đo độ ổn định.

Mỗi vòng: API unit, Web unit, Mobile unit, API e2e, rồi bật API (cổng 3300) để chạy
Web UI và Mobile UI bằng Playwright. Kết quả từng bước ghi vào summary.json sau mỗi bước.
Không in giá trị biến môi trường nào.
"""
import json
import os
import pathlib
import re
import subprocess
import sys
import time
import urllib.request

sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)

WT = pathlib.Path(r"D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/capstone-report-writing-rules-0c8cf5")
EVID = WT / "test-artifacts" / "2026-11-28-full-regression"
OUT = pathlib.Path(r"D:/tmp/stability")
PLAYWRIGHT = r"C:/Users/quang/AppData/Local/npm-cache/_npx/5e2e484947874241/node_modules/playwright"
API_PORT = "3300"
API_BASE = f"http://127.0.0.1:{API_PORT}/api"
ROUNDS = int(sys.argv[1]) if len(sys.argv) > 1 else 3
THROTTLE_WAIT_S = 65


def load_env():
    env = dict(os.environ)
    for line in pathlib.Path(r"D:/tmp/cleanup/regression.env").read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            env[key] = value
    env["API_PORT"] = API_PORT
    env["FORCE_COLOR"] = "0"
    env["NO_COLOR"] = "1"
    return env


def kill_tree(pid):
    subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True)


def run(cmd, cwd, env, log_path, timeout_s):
    started = time.time()
    with open(log_path, "w", encoding="utf-8", errors="replace") as log:
        proc = subprocess.Popen(cmd, cwd=str(cwd), env=env, stdout=log, stderr=subprocess.STDOUT,
                                shell=isinstance(cmd, str))
        try:
            code = proc.wait(timeout=timeout_s)
        except subprocess.TimeoutExpired:
            kill_tree(proc.pid)
            proc.wait()
            code = "timeout"
    duration = round(time.time() - started, 1)
    text = pathlib.Path(log_path).read_text(encoding="utf-8", errors="replace")
    return code, duration, text


def parse_jest(text):
    out = {}
    for label, key in (("Test Suites:", "suites"), ("Tests:", "tests")):
        lines = [l for l in text.splitlines() if l.strip().startswith(label)]
        if not lines:
            continue
        line = lines[-1]
        counts = {k: int(v) for v, k in re.findall(r"(\d+) (passed|failed|skipped|todo|total)", line)}
        out[key] = counts
    out["failed_names"] = sorted(set(re.findall(r"^\s*●\s+(.+?)\s*$", text, flags=re.M)))[:40]
    return out


def parse_node_test(text):
    counts = {}
    for key, value in re.findall(r"^[#ℹ]\s*(tests|suites|pass|fail|cancelled|skipped|todo)\s+(\d+)\s*$", text, flags=re.M):
        counts[key] = int(value)
    failed = re.findall(r"^\s*not ok \d+ - (.+)$", text, flags=re.M)
    failed += re.findall(r"^\s*✖\s+(.+?)(?:\s+\(\d+(?:\.\d+)?ms\))?\s*$", text, flags=re.M)
    counts["failed_names"] = sorted(set(failed))[:40]
    return counts


def parse_capture(text, cases_path):
    match = re.findall(r"^TOTAL (\d+) PASS (\d+) FAIL (\d+)\s*$", text, flags=re.M)
    out = {}
    if match:
        total, passed, failed = (int(x) for x in match[-1])
        out.update(total=total, passed=passed, failed=failed)
    if cases_path.exists():
        cases = json.loads(cases_path.read_text(encoding="utf-8"))
        out["failed_cases"] = [
            {"id": c.get("id"), "title": c.get("title"), "detail": c.get("detail"), "error": c.get("error"),
             "problems": c.get("problems"), "alerts": c.get("alerts")}
            for c in cases if c.get("status") != "PASS"
        ]
        rt = {}
        for c in cases:
            if c.get("id") in ("WEB-RT-02", "MB-RT-01") and isinstance(c.get("detail"), dict):
                rt[c["id"]] = {k: c["detail"].get(k) for k in ("latencyMs", "firstRefetchMs", "reloads", "callsInQuietWindow", "createStatus", "appeared", "streamOpened") if k in c["detail"]}
                rt[c["id"]]["status"] = c.get("status")
        out["realtime"] = rt
    return out


def wait_health(proc, deadline_s=120):
    end = time.time() + deadline_s
    while time.time() < end:
        if proc.poll() is not None:
            return False
        try:
            with urllib.request.urlopen(f"{API_BASE}/health", timeout=3) as res:
                if res.status == 200:
                    return True
        except Exception:
            pass
        time.sleep(1)
    return False


def warm_up():
    """Nạp trước bundle Metro (cache vừa xoá) và kiểm tra hai frontend đã trỏ tới cổng 3300."""
    notes = {}
    started = time.time()
    html = urllib.request.urlopen("http://localhost:8081/", timeout=60).read().decode("utf-8", "replace")
    scripts = re.findall(r'<script[^>]+src="([^"]+)"', html)
    bundle = next((s for s in scripts if ".bundle" in s), None)
    if bundle:
        url = bundle if bundle.startswith("http") else "http://localhost:8081" + bundle
        body = urllib.request.urlopen(url, timeout=600).read().decode("utf-8", "replace")
        notes["expo_bundle_bytes"] = len(body)
        notes["expo_points_to_3300"] = f"localhost:{API_PORT}/api" in body
        notes["expo_points_to_3000"] = "localhost:3000/api" in body
    notes["expo_warmup_s"] = round(time.time() - started, 1)
    client = urllib.request.urlopen("http://localhost:5173/src/services/api/client.ts", timeout=60).read().decode("utf-8", "replace")
    notes["web_points_to_3300"] = f"localhost:{API_PORT}/api" in client
    return notes


def main():
    env = load_env()
    OUT.mkdir(parents=True, exist_ok=True)
    summary_path = OUT / "summary.json"
    summary = {"started_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "rounds": [], "api_port": API_PORT}
    summary["warmup"] = warm_up()
    print("warmup", json.dumps(summary["warmup"]))

    def save():
        summary_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")

    save()
    capture_env = dict(env)
    capture_env.update(PLAYWRIGHT_MODULE=PLAYWRIGHT, ICD_API_BASE=API_BASE, ICD_API_MATCH=f":{API_PORT}/api",
                       ICD_WEB_BASE="http://localhost:5173", ICD_MOBILE_BASE="http://localhost:8081")

    for n in range(1, ROUNDS + 1):
        rdir = OUT / f"round-{n}"
        (rdir / "logs").mkdir(parents=True, exist_ok=True)
        rnd = {"round": n, "started_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "steps": {}}
        summary["rounds"].append(rnd)
        round_started = time.time()

        unit_steps = [
            ("api-unit", "pnpm --filter @icd/api test", parse_jest, 900),
            ("web-unit", "pnpm --filter @icd/web run test", parse_node_test, 900),
            ("mobile-unit", "pnpm --filter @icd/mobile run test", parse_node_test, 900),
            ("api-e2e", "pnpm --filter @icd/api run test:e2e", parse_jest, 1800),
        ]
        for name, cmd, parser, timeout_s in unit_steps:
            code, duration, text = run(cmd, WT, env, rdir / "logs" / f"{name}.log", timeout_s)
            rnd["steps"][name] = {"exit": code, "duration_s": duration, **parser(text)}
            print(f"round {n} {name}: exit={code} {duration}s {json.dumps({k: v for k, v in rnd['steps'][name].items() if k not in ('exit', 'duration_s')}, ensure_ascii=False)[:400]}")
            save()

        api_log = open(rdir / "logs" / "api-server.log", "w", encoding="utf-8", errors="replace")
        api_started = time.time()
        api = subprocess.Popen(["node", "dist/main.js"], cwd=str(WT / "apps" / "api"), env=env,
                               stdout=api_log, stderr=subprocess.STDOUT)
        healthy = wait_health(api)
        rnd["steps"]["api-start"] = {"healthy": healthy, "duration_s": round(time.time() - api_started, 1)}
        print(f"round {n} api-start healthy={healthy}")
        save()
        try:
            if healthy:
                cenv = dict(capture_env, ICD_OUT_DIR=str(rdir))
                code, duration, text = run(["node", str(EVID / "capture-web.mjs")], WT, cenv,
                                           rdir / "logs" / "web-ui.log", 900)
                rnd["steps"]["web-ui"] = {"exit": code, "duration_s": duration, **parse_capture(text, rdir / "web-cases.json")}
                print(f"round {n} web-ui: exit={code} {duration}s total={rnd['steps']['web-ui'].get('total')} failed={rnd['steps']['web-ui'].get('failed')}")
                save()

                time.sleep(THROTTLE_WAIT_S)

                code, duration, text = run(["node", str(EVID / "capture-mobile.mjs")], WT, cenv,
                                           rdir / "logs" / "mobile-ui.log", 900)
                rnd["steps"]["mobile-ui"] = {"exit": code, "duration_s": duration, **parse_capture(text, rdir / "mobile-cases.json")}
                print(f"round {n} mobile-ui: exit={code} {duration}s total={rnd['steps']['mobile-ui'].get('total')} failed={rnd['steps']['mobile-ui'].get('failed')}")
                save()
        finally:
            kill_tree(api.pid)
            api.wait()
            api_log.close()
        rnd["duration_s"] = round(time.time() - round_started, 1)
        save()

    summary["finished_at"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    save()
    print("DONE")


if __name__ == "__main__":
    main()
