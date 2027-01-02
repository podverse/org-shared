"""Small subprocess wrapper that keeps commands testable."""

from __future__ import annotations

import os
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Iterable, List, Mapping, Optional, Sequence, Union

from config import ORG_SHARED_ROOT


class CommandError(RuntimeError):
    def __init__(self, argv, returncode, stdout="", stderr=""):
        self.argv = list(argv)
        self.returncode = returncode
        self.stdout = stdout
        self.stderr = stderr
        message = "command failed (%d): %s" % (
            returncode,
            " ".join(str(part) for part in self.argv),
        )
        detail = (stderr or stdout or "").strip()
        if detail:
            message += "\n" + detail[-4000:]
        super().__init__(message)


@dataclass
class Result:
    returncode: int
    stdout: str
    stderr: str

    @property
    def ok(self):
        return self.returncode == 0


def _direnv_candidates():
    candidates = [ORG_SHARED_ROOT]
    try:
        common = subprocess.run(
            ["git", "-C", str(ORG_SHARED_ROOT), "rev-parse", "--git-common-dir"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if common.returncode == 0 and common.stdout.strip():
            git_dir = Path(common.stdout.strip())
            if not git_dir.is_absolute():
                git_dir = ORG_SHARED_ROOT / git_dir
            candidates.append(git_dir.resolve().parent)
    except (OSError, subprocess.TimeoutExpired):
        pass
    candidates.append(Path.home() / "repos" / "pv" / "org-shared")
    seen = []
    for path in candidates:
        if path not in seen and path.is_dir():
            seen.append(path)
    return seen


def _direnv_environment():
    if shutil.which("bao") and shutil.which("node"):
        return None
    shell = shutil.which("bash")
    if not shell:
        return None
    script = 'eval "$(direnv export bash 2>/dev/null)" >/dev/null 2>&1; env -0'
    for candidate in _direnv_candidates():
        try:
            completed = subprocess.run(
                [shell, "-c", script],
                cwd=str(candidate),
                capture_output=True,
                timeout=30,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired):
            continue
        if completed.returncode != 0 or not completed.stdout:
            continue
        env = {}
        for entry in completed.stdout.split(b"\0"):
            if not entry or b"=" not in entry:
                continue
            key, value = entry.split(b"=", 1)
            env[key.decode("utf-8", "surrogateescape")] = value.decode(
                "utf-8", "surrogateescape"
            )
        if "PATH" in env and (shutil.which("bao", path=env["PATH"]) or shutil.which("node", path=env["PATH"])):
            return env
    return None


PROMPT_DISABLED_ENV = {
    "GIT_TERMINAL_PROMPT": "0",
    "GH_PROMPT_DISABLED": "1",
}


def default_env(base: Optional[Mapping[str, str]] = None):
    env = dict(os.environ if base is None else base)
    extra = _direnv_environment()
    if extra:
        env.update(extra)
    env.update(PROMPT_DISABLED_ENV)
    return env


def find_tool(name: str, env: Optional[Mapping[str, str]] = None) -> Optional[str]:
    env = default_env() if env is None else dict(env)
    path = env.get("PATH", "")
    return shutil.which(name, path=path)


class Runner:
    def __init__(self, base_env: Optional[Mapping[str, str]] = None):
        self.base_env = default_env(base_env)

    def env(self, extra: Optional[Mapping[str, str]] = None, replace: bool = False):
        env = dict(self.base_env) if not replace else dict(PROMPT_DISABLED_ENV)
        if extra:
            env.update(extra)
        return env

    def run(
        self,
        argv: Sequence[Union[str, Path]],
        cwd: Optional[Union[str, Path]] = None,
        env: Optional[Mapping[str, str]] = None,
        check: bool = True,
        input_text: Optional[str] = None,
        timeout: Optional[int] = None,
        shell: bool = False,
    ) -> Result:
        command = [str(part) for part in argv]
        try:
            completed = subprocess.run(
                command,
                cwd=str(cwd) if cwd else None,
                env=dict(env) if env is not None else self.base_env,
                input=input_text if not shell else None,
                text=True,
                capture_output=True,
                timeout=timeout,
                shell=shell,
                check=False,
            )
        except FileNotFoundError:
            result = Result(127, "", "command not found: %s" % command[0])
            if check:
                raise CommandError(command, 127, "", result.stderr)
            return result
        result = Result(completed.returncode, completed.stdout or "", completed.stderr or "")
        if check and result.returncode != 0:
            raise CommandError(command, result.returncode, result.stdout, result.stderr)
        return result

    def output(
        self,
        argv: Sequence[Union[str, Path]],
        cwd: Optional[Union[str, Path]] = None,
        env: Optional[Mapping[str, str]] = None,
        timeout: Optional[int] = None,
    ) -> str:
        return self.run(argv, cwd=cwd, env=env, check=True, timeout=timeout).stdout.strip()


def git(repo_path: Path, *args, **kwargs):
    runner = kwargs.pop("runner", None) or Runner()
    return runner.run(["git", "-C", str(repo_path), *args], **kwargs)


def git_output(repo_path: Path, *args, **kwargs):
    runner = kwargs.pop("runner", None) or Runner()
    return git(repo_path, *args, runner=runner, **kwargs).stdout.strip()


def optional_list(value: Optional[Iterable[str]]) -> List[str]:
    return list(value) if value else []
