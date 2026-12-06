"""Stable, shell-quoting-safe probes used by the Windows model manager."""
from __future__ import annotations

from importlib.metadata import PackageNotFoundError, version
from pathlib import Path
import re
import sys


def _release_tuple(value: str):
    match = re.fullmatch(
        r"(\d+(?:\.\d+)*)(?:\.post\d+)?(?:\+[0-9A-Za-z]+(?:[._-][0-9A-Za-z]+)*)?",
        value,
    )
    if not match:
        return None
    parts = [int(part) for part in match.group(1).split(".")]
    while len(parts) > 1 and parts[-1] == 0:
        parts.pop()
    return tuple(parts)


def _version_satisfies(installed: str, constraint: str) -> bool:
    actual = _release_tuple(installed)
    if actual is None:
        return False
    if constraint.startswith("=="):
        expected = _release_tuple(constraint[2:])
        return expected is not None and actual == expected
    match = re.fullmatch(r">=([0-9.]+),<([0-9.]+)", constraint)
    if not match:
        raise ValueError(f"Unsupported version constraint: {constraint}")
    lower, upper = (_release_tuple(part) for part in match.groups())
    return lower is not None and upper is not None and lower <= actual < upper


def main():
    if len(sys.argv) < 2:
        raise SystemExit("Expected probe mode: python, stack, torch-runtime, inventory, or instance-key")
    mode = sys.argv[1]
    if mode == "python":
        print("\t".join((str(sys.version_info.major), str(sys.version_info.minor),
                          sys.version.split()[0], sys.executable)))
        return
    if mode == "stack":
        requirements = {
            "torch": ">=2.11,<3",
            "transformers": "==4.57.6",
            "scikit-learn": ">=1.8,<1.9",
            "joblib": ">=1.5,<2",
            "safetensors": ">=0.8,<1",
            "numpy": ">=2,<3",
        }
        found = []
        for package, constraint in requirements.items():
            try:
                installed = version(package)
                if not _version_satisfies(installed, constraint):
                    found.append(f"INCOMPATIBLE (installed {installed}, requires {constraint})")
                else:
                    found.append(installed)
            except PackageNotFoundError:
                found.append("MISSING")
            except Exception as error:
                found.append(f"ERROR ({type(error).__name__}: {error})")
        print("\t".join(found))
        return
    if mode == "torch-runtime":
        try:
            import torch
        except Exception as error:
            print(f"ERROR\t{type(error).__name__}\t{error}")
            return
        print(f"OK\t{torch.__version__}\t{torch.cuda.is_available()}")
        return
    if mode in ("inventory", "instance-key"):
        if len(sys.argv) != 3:
            raise SystemExit(f"{mode} mode requires the app's local_runtime directory")
        sys.path.insert(0, str(Path(sys.argv[2]).resolve()))
        import server
        import json
        if mode == "instance-key":
            print(server.service_instance_key())
        else:
            print(json.dumps(server.public_models(), ensure_ascii=True))
        return
    raise SystemExit(f"Unknown probe mode: {mode}")


if __name__ == "__main__":
    main()
