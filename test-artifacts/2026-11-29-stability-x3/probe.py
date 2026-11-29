import os, pathlib, subprocess, sys, time, urllib.request
sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
sys.path.insert(0, r"D:/tmp/stability")
WT = pathlib.Path(r"D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/capstone-report-writing-rules-0c8cf5")
env = dict(os.environ)
for line in pathlib.Path(r"D:/tmp/cleanup/regression.env").read_text(encoding="utf-8").splitlines():
    if line and not line.startswith("#") and "=" in line:
        k, v = line.split("=", 1)
        env[k] = v
env["API_PORT"] = "3300"
env["PLAYWRIGHT_MODULE"] = r"C:/Users/quang/AppData/Local/npm-cache/_npx/5e2e484947874241/node_modules/playwright"
env["PROBE_OUT"] = sys.argv[1] if len(sys.argv) > 1 else r"D:/tmp/stability/probe-before.json"
log = open(r"D:/tmp/stability/probe-api.log", "w", encoding="utf-8", errors="replace")
api = subprocess.Popen(["node", "dist/main.js"], cwd=str(WT / "apps" / "api"), env=env, stdout=log, stderr=subprocess.STDOUT)
try:
    for _ in range(120):
        try:
            if urllib.request.urlopen("http://127.0.0.1:3300/api/health", timeout=3).status == 200:
                break
        except Exception:
            time.sleep(1)
    code = subprocess.call(["node", r"D:/tmp/stability/probe.mjs"], env=env)
    print("probe exit", code)
finally:
    subprocess.run(["taskkill", "/PID", str(api.pid), "/T", "/F"], capture_output=True)
    log.close()
