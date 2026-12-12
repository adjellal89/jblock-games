#!/usr/bin/env python3
"""Adds `include snippets/<SNIPPET>;` to every nginx server block for the domain.
Backs up each file it touches, runs `nginx -t`, and restores the backups if the test fails."""
import glob, os, re, shutil, subprocess, sys, time

domain = os.environ.get("DOMAIN", "jblock.gg")
root = os.environ.get("NGINX_DIR", "/etc/nginx")
dry = os.environ.get("SNITCH_DRY") == "1"
snip = "snippets/" + os.environ.get("SNIPPET", "snitch.conf")
want = {domain, "www." + domain}
line_re = re.compile(r"^(\s*)server_name\s+([^;]+);")
backup_dir = "/root/snitch-nginx-backup-" + time.strftime("%Y%m%d-%H%M%S")

paths = set()
for pat in ("sites-enabled/*", "conf.d/*.conf"):
    for p in glob.glob(os.path.join(root, pat)):
        if os.path.isfile(p):
            paths.add(os.path.realpath(p))
if os.path.isfile(os.path.join(root, "nginx.conf")):
    paths.add(os.path.realpath(os.path.join(root, "nginx.conf")))

changed, already = [], False
for p in sorted(paths):
    src = open(p).read()
    if snip in src:
        already = True
        continue
    out, hit = [], False
    for line in src.splitlines(keepends=True):
        out.append(line)
        m = line_re.match(line)
        if m and want & set(m.group(2).split()):
            out.append(m.group(1) + "include " + snip + ";\n")
            hit = True
    if hit:
        changed.append((p, src, "".join(out)))

if not changed:
    print("    nginx already includes the snippet." if already else
          "    Could not find a server block for %s. Add this line inside it by hand, then reload nginx:\n        include %s;" % (domain, snip))
    if already and not dry:
        subprocess.run(["nginx", "-t"], check=True)
        subprocess.run(["systemctl", "reload", "nginx"], check=True)
    sys.exit(0)

if not dry:
    os.makedirs(backup_dir, exist_ok=True)
for p, src, new in changed:
    if not dry:
        shutil.copy2(p, os.path.join(backup_dir, p.strip("/").replace("/", "__")))
    open(p, "w").write(new)
    print("    patched " + p)
if dry:
    sys.exit(0)
if subprocess.run(["nginx", "-t"]).returncode != 0:
    for p, src, new in changed:
        open(p, "w").write(src)
    print("    nginx -t failed, so every change was rolled back. The game service is still running on localhost.")
    sys.exit(1)
subprocess.run(["systemctl", "reload", "nginx"], check=True)
print("    nginx reloaded. Backups in " + backup_dir)
