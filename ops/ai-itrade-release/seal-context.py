"""Seal committed regular-file bytes without extracting filesystem metadata."""
import datetime
import hashlib
import io
import json
import pathlib
import re
import sys
import tarfile

source, destination, sha = sys.argv[1:]
assert re.fullmatch(r"[0-9a-f]{40}", sha)
assert not pathlib.Path(destination).exists()
files = []
seen = set()
with tarfile.open(source, "r:") as original, tarfile.open(destination, "w:") as sealed:
    for member in original:
        if member.isdir():
            continue
        assert member.isfile(), "Only committed regular files are build inputs"
        name = member.name
        path = pathlib.PurePosixPath(name)
        assert str(path) == name and not path.is_absolute()
        assert all(part not in ("..", ".git", ".local-data", ".artifacts", "node_modules")
                   and not part.startswith("._") for part in path.parts)
        assert not re.search(r"(?:^|/)\.env(?:$|\.)|\.(?:pem|key|p12|dump)$", name)
        assert name not in seen
        seen.add(name)
        data = original.extractfile(member).read()
        files.append({"path": name, "sha256": hashlib.sha256(data).hexdigest()})
        clean = tarfile.TarInfo(name)
        clean.size = len(data)
        clean.mode = 0o755 if member.mode & 0o111 else 0o644
        sealed.addfile(clean, io.BytesIO(data))
    manifest = {"contract": "ai-itrade.build-context/v1", "sourceSha": sha,
                "preparedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                "nodeMajor": 24, "pnpm": "10.0.0",
                "targetPlatform": "BUILD_NATIVE_ON_SERVER_OR_EXPLICITLY_SELECT_TARGET",
                "containsPrivateConfiguration": False, "containsDatabase": False,
                "files": files}
    encoded = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode()
    metadata = tarfile.TarInfo("BUILD-CONTEXT.json")
    metadata.size = len(encoded)
    metadata.mode = 0o644
    sealed.addfile(metadata, io.BytesIO(encoded))
pathlib.Path(destination).with_name("BUILD-CONTEXT.json").write_bytes(encoded)
print(json.dumps({"status": "SEALED", "sourceSha": sha, "files": len(files),
                  "archiveSha256": hashlib.sha256(pathlib.Path(destination).read_bytes()).hexdigest()}))
