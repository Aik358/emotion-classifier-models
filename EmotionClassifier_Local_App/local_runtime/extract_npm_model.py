"""Extract only the requested model ZIP from a verified npm tarball."""
from __future__ import annotations

import argparse
from pathlib import Path, PurePosixPath
import shutil
import tarfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tarball", type=Path)
    parser.add_argument("bundle", help="Expected ZIP asset name, for example bert_base.zip.")
    parser.add_argument("destination", type=Path)
    parser.add_argument("--max-bytes", type=int, required=True)
    args = parser.parse_args()
    args.destination.parent.mkdir(parents=True, exist_ok=True)
    with tarfile.open(args.tarball, "r:gz") as package:
        matches = []
        for member in package.getmembers():
            name = PurePosixPath(member.name)
            if name.name == args.bundle and member.isfile():
                matches.append(member)
        if len(matches) != 1:
            raise SystemExit(f"Expected exactly one {args.bundle} in the npm package; found {len(matches)}.")
        if matches[0].size != args.max_bytes:
            raise SystemExit(f"The npm model asset size differs from the pinned manifest: {matches[0].size} bytes.")
        source = package.extractfile(matches[0])
        if source is None:
            raise SystemExit("Could not read the model archive from the npm package.")
        with source, args.destination.open("xb") as destination:
            shutil.copyfileobj(source, destination, length=8 * 1024 * 1024)
    print(f"Found {args.bundle} in the verified npm tarball.")


if __name__ == "__main__":
    main()
