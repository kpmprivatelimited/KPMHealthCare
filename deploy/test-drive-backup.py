import hashlib, importlib.util, pathlib, subprocess, tarfile, tempfile
spec=importlib.util.spec_from_file_location("publisher","deploy/publish-drive-backup.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
with tempfile.TemporaryDirectory() as root:
 base=pathlib.Path(root);src=base/"source";src.mkdir();out=base/"output";out.mkdir()
 for name in ("roles.sql","schema.sql","data.sql"): (src/name).write_text("synthetic")
 (src/"storage").mkdir();(src/"storage"/"fixture.txt").write_text("synthetic report")
 (src/"SHA256SUMS").write_text("\n".join(m.digest(p)+"  "+p.relative_to(src).as_posix() for p in src.rglob("*") if p.is_file())+"\n")
 m.check_source(src)
 dest=out/"fixture.tar.gz.gpg"
 m.archive_and_encrypt(src,dest,"synthetic-only-test-passphrase")
 restored=out/"restored.tar.gz"
 subprocess.run(["gpg","--batch","--yes","--pinentry-mode","loopback","--passphrase-fd","0","--output",str(restored),"--decrypt",str(dest)],input=b"synthetic-only-test-passphrase\n",check=True)
 with tarfile.open(restored) as t: assert t.extractfile("kpm-export/storage/fixture.txt").read()==b"synthetic report"
 (src/"data.sql").write_text("corrupted")
 try: m.check_source(src)
 except ValueError: pass
 else: raise AssertionError("Corrupt export accepted")
 print("Synthetic encrypted archive, restore and manifest verification passed.")
