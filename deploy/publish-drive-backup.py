#!/usr/bin/env python3
"""Encrypt a completed KPM export locally, upload to a private Google Drive, verify bytes.
Does not create the database export or connect to Supabase. Run on the authorized backup PC.
"""
import argparse
import datetime as dt
import getpass
import hashlib
from pathlib import Path
import secrets
import re
import shutil
import stat
import subprocess
import tarfile
import tempfile

REMOTE = "kpm-drive:KPM-Backups/production"
REQUIRED_FILES = ("roles.sql", "schema.sql", "data.sql", "SHA256SUMS")

def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def check_source(source):
    if not source.is_dir():
        raise ValueError("Export folder not found")
    for name in REQUIRED_FILES:
        if not (source / name).is_file() or (source / name).stat().st_size == 0:
            raise ValueError("Missing completed export file: " + name)
    if not (source / "storage").is_dir():
        raise ValueError("Missing storage snapshot directory (may be empty if verified)")
    expected = {}
    manifest = source / 'SHA256SUMS'
    for line in manifest.read_text(encoding='utf-8-sig').splitlines():
        match = re.fullmatch(r'([0-9a-fA-F]{64}) [ *](.+)', line)
        if not match:
            raise ValueError('Malformed SHA256SUMS entry')
        rel = match.group(2).replace('\\', '/')
        path = Path(rel)
        if path.is_absolute() or '..' in path.parts or ':' in rel:
            raise ValueError('Unsafe manifest path')
        key = path.as_posix()
        if key in expected or key == 'SHA256SUMS':
            raise ValueError('Duplicate or recursive manifest entry')
        expected[key] = match.group(1).lower()
    actual = set()
    for p in source.rglob("*"):
        st = p.lstat()
        if p.is_symlink() or getattr(st, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0):
            raise ValueError("Links and junctions are not allowed in backup source")
        if not (stat.S_ISREG(st.st_mode) or stat.S_ISDIR(st.st_mode)):
            raise ValueError("Special files are not allowed in backup source")
        if stat.S_ISREG(st.st_mode) and p != manifest:
            rel = p.relative_to(source).as_posix()
            actual.add(rel)
            if expected.get(rel) != digest(p):
                raise ValueError('Missing or incorrect file checksum in export manifest')
    if actual != set(expected):
        raise ValueError('Manifest contains missing files')

def archive_and_encrypt(source, output, passphrase):
    # Temporary plaintext exists only on the operator-confirmed encrypted local disk.
    with tempfile.TemporaryDirectory(prefix="kpm-local-", dir=output.parent) as tmpdir:
        archive = Path(tmpdir) / "export.tar.gz"
        with tarfile.open(archive, "w:gz") as t:
            t.add(source, arcname="kpm-export")
        partial = output.with_suffix(".partial")
        try:
            subprocess.run(
                ["gpg", "--batch", "--pinentry-mode", "loopback",
                 "--passphrase-fd", "0", "--cipher-algo", "AES256",
                 "--symmetric", "--output", str(partial), str(archive)],
                input=(passphrase + "\n").encode("utf-8"), check=True
            )
            if not partial.is_file() or partial.stat().st_size == 0:
                raise RuntimeError("No encrypted archive created")
            if output.exists():
                raise FileExistsError("Output exists")
            partial.rename(output)
        finally:
            partial.unlink(missing_ok=True)

def verify_remote(path):
    proc = subprocess.Popen(["rclone", "cat", path], stdout=subprocess.PIPE)
    h = hashlib.sha256()
    with proc.stdout as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    if proc.wait():
        raise RuntimeError("Could not read cloud copy")
    return h.hexdigest()

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Completed export folder, outside synced folders")
    parser.add_argument("encrypted_dir", type=Path, help="Existing encrypted local output folder")
    args = parser.parse_args()
    source, outdir = args.source.resolve(), args.encrypted_dir.resolve()
    if source == outdir or source in outdir.parents or outdir in source.parents:
        raise ValueError("Use distinct, non-nested source and output folders")
    if not outdir.is_dir():
        raise ValueError("Create the encrypted output folder before running")
    for command in ("gpg", "rclone"):
        if not shutil.which(command):
            raise RuntimeError(command + " is not installed")
    check_source(source)
    remotes = subprocess.check_output(["rclone", "listremotes", "--long"], text=True)
    if not any(row.split() == ["kpm-drive:", "drive"] for row in remotes.splitlines()):
        raise RuntimeError("Configure the authorized kpm-drive Google Drive remote first")
    if input("Confirm that source/output are on an encrypted operator-controlled disk, export is complete, and Drive folder is private (type YES): ") != "YES":
        raise SystemExit("Cancelled; no files sent.")
    password = getpass.getpass("Archive passphrase (at least 16 characters): ")
    if len(password) < 16 or password != getpass.getpass("Repeat archive passphrase: "):
        raise ValueError("Passphrase too short or confirmation did not match")
    name = "KPM-production-" + dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + secrets.token_hex(4) + ".tar.gz.gpg"
    output = outdir / name
    archive_and_encrypt(source, output, password)
    del password
    sha = digest(output)
    remote = REMOTE + "/" + name
    # Upload only the encrypted archive, never the source directory or secrets.
    subprocess.run(["rclone", "copyto", str(output), remote, "--immutable"], check=True)
    if verify_remote(remote) != sha:
        raise RuntimeError("Cloud copy checksum mismatch. Keep local archive and investigate.")
    print("Encrypted local and Google Drive copies match SHA-256:", sha)
    print("Archive:", name)
    print("Do not delete the local copy. A separate restore drill is still required.")

if __name__ == "__main__":
    main()
