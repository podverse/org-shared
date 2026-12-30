"""Markdown run log for alpha deploys."""

from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional

from config import LOG_ROOT


class RunLog:
    def __init__(self, path: Optional[Path] = None, prefix: str = "", echo: bool = False):
        if path is None:
            stamp = datetime.now().strftime("%Y%m%d-%H%M")
            LOG_ROOT.mkdir(parents=True, exist_ok=True)
            name = "%s-%s.md" % (stamp, prefix) if prefix else "%s.md" % stamp
            path = LOG_ROOT / name
        self.path = Path(path)
        self.echo = echo
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if not self.path.exists():
            self.path.write_text(
                "# abcpodversemetaboostalphadeploy — %s\n\n"
                % datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                encoding="utf-8",
            )

    def append(self, heading: str, payload: Any = None):
        text = "\n## %s\n" % heading
        if payload is None:
            text += "\n"
        elif isinstance(payload, str):
            text += "\n%s\n" % payload.rstrip()
            if not text.endswith("\n\n"):
                text += "\n"
        else:
            text += "\n```json\n%s\n```\n" % json.dumps(
                payload, indent=2, sort_keys=True, default=str
            )
        with self.path.open("a", encoding="utf-8") as handle:
            handle.write(text)
        if self.echo:
            print("## %s" % heading, file=sys.stderr, flush=True)

    def line(self, text: str):
        with self.path.open("a", encoding="utf-8") as handle:
            handle.write("\n%s\n" % text)
        if self.echo:
            print(text, file=sys.stderr, flush=True)


def newest_log() -> Optional[Path]:
    if not LOG_ROOT.is_dir():
        return None
    files = sorted(
        (p for p in LOG_ROOT.glob("*.md") if p.is_file()),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    return files[0] if files else None
