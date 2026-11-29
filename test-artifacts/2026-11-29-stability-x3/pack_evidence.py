"""Gom bằng chứng chạy lặp 3 vòng vào thư mục test-artifacts, rút gọn danh sách lỗi lặp và quét bí mật.

Không in giá trị bí mật nào: chỉ in tên tệp và số lần trùng.
"""
import collections
import json
import pathlib
import re
import shutil
import sys

sys.stdout.reconfigure(encoding="utf-8")

SRC = pathlib.Path(r"D:/tmp/stability")
WT = pathlib.Path(r"D:/Project/Đồ Án 4 +Mobile/icd-management/.claude/worktrees/capstone-report-writing-rules-0c8cf5")
DST = WT / "test-artifacts" / "2026-11-29-stability-x3"
UUID = re.compile(r"/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

SCREENSHOTS = {
    1: {"mobile": ["14-gate-notifications.jpg", "23-operator-error.jpg"], "web": ["16-gate-in.png", "40-role-operator.png"]},
    3: {"web": ["11-work-queue.png", "12-manifests.png", "13-containers.png", "40-role-operator.png",
                "50-realtime-before.png", "51-realtime-after.png"],
        "mobile": ["23-operator-home.jpg", "44-realtime-before.jpg", "45-realtime-after.jpg"]},
}


def kind_of(problem):
    text = problem if isinstance(problem, str) else json.dumps(problem, ensure_ascii=False)
    if "429" in text:
        return "http-429"
    if "ERR_NETWORK_CHANGED" in text:
        return "net-changed"
    return "other"


def compact_case(case):
    case = dict(case)
    problems = case.get("problems")
    if isinstance(problems, list) and len(problems) > 5:
        kinds = collections.Counter(kind_of(p) for p in problems)
        samples, seen = [], set()
        for p in problems:
            k = kind_of(p)
            if k not in seen:
                seen.add(k)
                samples.append(p)
        case["problems"] = {"count": len(problems), "byKind": dict(kinds), "firstOfEachKind": samples,
                            "note": "Rút gọn khi đóng gói bằng chứng; bản đầy đủ có cùng nội dung lặp lại."}
    alerts = case.get("alerts")
    if isinstance(alerts, list):
        out = []
        for a in alerts:
            if isinstance(a, str) and len(a) > 400:
                out.append(a[:400] + f" … [rút gọn, độ dài gốc {len(a)} ký tự, {a.count('|') + 1} mục]")
            else:
                out.append(a)
        case["alerts"] = out
    return case


def compact_cases_file(src, dst):
    cases = json.loads(src.read_text(encoding="utf-8"))
    dst.write_text(json.dumps([compact_case(c) for c in cases], ensure_ascii=False, indent=1), encoding="utf-8")


def compact_summary(src, dst):
    summary = json.loads(src.read_text(encoding="utf-8"))
    for rnd in summary["rounds"]:
        for step in rnd["steps"].values():
            if "failed_cases" in step:
                step["failed_cases"] = [compact_case(c) for c in step["failed_cases"]]
    dst.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")


def compact_probe(src, dst):
    data = json.loads(src.read_text(encoding="utf-8"))
    patterns = collections.Counter()
    statuses = collections.defaultdict(collections.Counter)
    for r in data["reqs"]:
        key = f"{r['phase']} {r['m']} {UUID.sub('/:id', r['p'])}"
        patterns[key] += 1
        statuses[key][str(r["s"])] += 1
    out = {
        "note": "Đo sau vòng 3 (29/11/2026 16:38). 'login' = đăng nhập quản trị viên rồi chờ ổn định; "
                "'goto-manifests' = page.goto /app/manifests (tải lại SPA) rồi chờ ổn định.",
        "byPhase": data["byPhase"],
        "byEndpointPattern": [{"pattern": k, "count": n, "statuses": dict(statuses[k])}
                              for k, n in sorted(patterns.items(), key=lambda kv: -kv[1])],
    }
    dst.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")


def secret_values():
    values = []
    for line in pathlib.Path(r"D:/tmp/cleanup/regression.env").read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#") and "=" in line:
            name, value = line.split("=", 1)
            if any(t in name for t in ("PASSWORD", "SECRET", "KEY", "TOKEN", "DATABASE_URL")) and len(value) >= 6:
                values.append((name, value))
    return values


def scan(root):
    secrets = secret_values()
    patterns = {"jwt": re.compile(r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"), "gate-pass-token": re.compile(r"gp1\.[A-Za-z0-9_-]{8,}"),
                "mysql-url": re.compile(r"mysql://[^\s\"']+:[^\s\"'@]+@")}
    hits = []
    for path in root.rglob("*"):
        if not path.is_file() or path.suffix.lower() in (".png", ".jpg"):
            continue
        text = path.read_text(encoding="utf-8", errors="replace")
        for name, value in secrets:
            if value in text:
                hits.append((str(path.relative_to(root)), f"giá trị của {name}", text.count(value)))
        for label, rx in patterns.items():
            n = len(rx.findall(text))
            if n:
                hits.append((str(path.relative_to(root)), label, n))
    return hits


def main():
    # Chỉ xoá các tệp sinh tự động; giữ REPORT.md viết tay và không xoá chính thư mục gốc.
    DST.mkdir(parents=True, exist_ok=True)
    for child in DST.iterdir():
        if child.name == "REPORT.md":
            continue
        if child.is_dir():
            shutil.rmtree(child)
        else:
            child.unlink()
    for name in ("runner.log", "run_rounds.py", "probe.py", "probe.mjs", "pack_evidence.py", "db_growth.py", "db-growth.tsv"):
        shutil.copy2(SRC / name, DST / name)
    compact_summary(SRC / "summary.json", DST / "summary.json")
    compact_probe(SRC / "probe-before.json", DST / "probe-requests-per-load.json")
    for n in (1, 2, 3):
        rsrc, rdst = SRC / f"round-{n}", DST / f"round-{n}"
        (rdst / "logs").mkdir(parents=True, exist_ok=True)
        for log in sorted((rsrc / "logs").glob("*.log")):
            # Bỏ đường dẫn tuyệt đối của cây làm việc trong dòng tiêu đề pnpm, giống bộ bằng chứng 28/11.
            text = log.read_text(encoding="utf-8", errors="replace").replace(str(WT).replace("/", "\\"), "<repo>")
            (rdst / "logs" / log.name).write_text(text, encoding="utf-8")
        for cases in ("web-cases.json", "mobile-cases.json"):
            compact_cases_file(rsrc / cases, rdst / cases)
        for app, files in SCREENSHOTS.get(n, {}).items():
            (rdst / "screenshots" / app).mkdir(parents=True, exist_ok=True)
            for f in files:
                shutil.copy2(rsrc / "screenshots" / app / f, rdst / "screenshots" / app / f)
    hits = scan(DST)
    total = sum(p.stat().st_size for p in DST.rglob("*") if p.is_file())
    print(f"packed {sum(1 for p in DST.rglob('*') if p.is_file())} files, {total / 1e6:.2f} MB")
    for f, label, count in hits:
        print("SECRET-HIT", f, label, count)
    if not hits:
        print("secret scan: clean")
    sys.exit(1 if hits else 0)


if __name__ == "__main__":
    main()
