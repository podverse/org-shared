#!/usr/bin/env python3
"""Mint one short-lived per-operator GitHub App installation token on the host.

Reuses heuristics/functions from llm/scripts/github-app-command.py (#176/#177) and
prints JSON {token, expires_at} to stdout for the org-sandbox host launcher. The
App private key, OpenBao token, and podverse-alpha-deploy credentials never
leave the host.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import re
import sys
import time
from pathlib import Path

REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
OPENBAO_AGENT_PATH_RE = re.compile(
    r"^secret/infra/github/agents/[A-Za-z0-9][A-Za-z0-9._-]*$"
)
TOKEN_RE = re.compile(r"^ghs_\S{8,}$")
ALPHA_DEPLOY_RE = re.compile(r"alpha[-_]?deploy", re.IGNORECASE)
TOKEN_LIFETIME_SECONDS = 60 * 60


class TokenHelperError(RuntimeError):
    pass


def load_command_helper():
    repo_root = Path(__file__).resolve().parent.parent.parent
    helper_path = repo_root / "llm" / "scripts" / "github-app-command.py"
    spec = importlib.util.spec_from_file_location("github_app_command", helper_path)
    if spec is None or spec.loader is None:
        raise TokenHelperError("could not load host GitHub App helper")
    helper = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(helper)
    return helper


def validate_openbao_path(path):
    if not isinstance(path, str):
        raise TokenHelperError("GitHub App OpenBao path is required")
    value = path.strip()
    if ALPHA_DEPLOY_RE.search(value):
        raise TokenHelperError(
            "podverse-alpha-deploy credentials are excluded from org-sandbox"
        )
    if not value or ".." in value or not OPENBAO_AGENT_PATH_RE.match(value):
        raise TokenHelperError(
            "GitHub App path must match secret/infra/github/agents/<handle>"
        )
    return value


def validate_repo(repo):
    if not isinstance(repo, str) or not REPO_RE.match(repo):
        raise TokenHelperError("repository must be owner/name")
    return repo


def mint_token(repo, openbao_path, api_url=None, helper=None, now=None):
    repo = validate_repo(repo)
    app_path = validate_openbao_path(openbao_path)
    if helper is None:
        helper = load_command_helper()
    try:
        credentials = helper.load_app_credentials(app_path)
        token = helper.token_for_repo(
            repo,
            credentials,
            api_url=api_url or helper.DEFAULT_API_URL,
        )
    except TokenHelperError:
        raise
    except Exception as exc:
        helper_error = getattr(helper, "HelperError", ())
        message = (
            str(exc)
            if helper_error and isinstance(exc, helper_error)
            else "GitHub App token helper failed"
        )
        message = message.replace(
            "log in with your workstation user (workstation-<handle>) that can read this path",
            "log in with your workstation user (workstation-<handle>) that can read this path "
            "(admin/break-glass actions use operator)",
        )
        raise TokenHelperError(message) from None
    if (
        not isinstance(token, str)
        or not TOKEN_RE.match(token)
        or any(ch.isspace() for ch in token)
    ):
        raise TokenHelperError("helper did not return a ghs_ installation token")
    issued_at = int(time.time() if now is None else now)
    return {"token": token, "expires_at": issued_at + TOKEN_LIFETIME_SECONDS}


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", required=True, help="owner/repository for the installation")
    parser.add_argument(
        "--openbao-path",
        default=os.environ.get("AGENT_GITHUB_APP_PATH", ""),
        help="OpenBao path with app_id and github_app_pem (default: $AGENT_GITHUB_APP_PATH)",
    )
    parser.add_argument(
        "--api-url",
        default=os.environ.get("GITHUB_API_URL", ""),
        help="GitHub API base URL",
    )
    args = parser.parse_args(argv)
    if not args.openbao_path:
        raise TokenHelperError("--openbao-path or AGENT_GITHUB_APP_PATH is required")
    validate_repo(args.repo)
    validate_openbao_path(args.openbao_path)
    return args


def main(argv=None):
    try:
        args = parse_args(argv)
        result = mint_token(
            args.repo,
            args.openbao_path,
            api_url=args.api_url or None,
        )
    except TokenHelperError as exc:
        print("github-app-token: " + str(exc), file=sys.stderr)
        return 2
    print(json.dumps(result, separators=(",", ":")))
    return 0


if __name__ == "__main__":
    sys.exit(main())
