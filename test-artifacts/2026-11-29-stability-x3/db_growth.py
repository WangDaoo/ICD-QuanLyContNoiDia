"""Đếm số bản ghi theo mốc thời gian trong CSDL hồi quy (chỉ đọc). Không in thông tin đăng nhập."""
import os
import pathlib
import subprocess
import sys
from urllib.parse import unquote, urlparse

sys.stdout.reconfigure(encoding="utf-8")
env = {}
for line in pathlib.Path(r"D:/tmp/cleanup/regression.env").read_text(encoding="utf-8").splitlines():
    if line and not line.startswith("#") and "=" in line:
        k, v = line.split("=", 1)
        env[k] = v
url = urlparse(env["DATABASE_URL"])
db = url.path.lstrip("/").split("?")[0]
assert db.endswith("_e2e"), "không phải CSDL e2e"
MYSQL = r"C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe"
# Mốc UTC: bắt đầu chụp Web 28/11, bắt đầu vòng 1/2/3 ngày 29/11 (giờ VN trừ 7) và hiện tại.
marks = [("A_2811_web_start", "2026-11-28 15:33:06"), ("B_round1_start", "2026-11-29 08:34:37"),
         ("C_round2_start", "2026-11-29 08:54:52"), ("D_round3_start", "2026-11-29 09:15:19"),
         ("E_now", "2100-01-01 00:00:00")]
tables = ["container_visit", "manifest", "master_bl", "house_bl", "transport_handover", "audit_log"]
parts = []
for label, ts in marks:
    for t in tables:
        parts.append(f"SELECT '{label}' AS mark, '{t}' AS tbl, COUNT(*) AS n FROM `{t}` WHERE created_at < '{ts}'")
sql = " UNION ALL ".join(parts) + ";"
proc = subprocess.run([MYSQL, "-h", url.hostname, "-P", str(url.port or 3306), "-u", unquote(url.username), "-D", db,
                       "--batch", "--skip-column-names", "-e", sql],
                      env=dict(os.environ, MYSQL_PWD=unquote(url.password or "")), capture_output=True, text=True,
                      encoding="utf-8", errors="replace")
if proc.returncode:
    print("mysql lỗi:", proc.stderr.replace(unquote(url.password or "") or "\x00", "***")[:500])
    sys.exit(1)
print(proc.stdout)
