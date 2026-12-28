"""Mint short-lived podverse-alpha-deploy GitHub App tokens from OpenBao.

The token is injected only through environment variables. Git is configured to
speak HTTPS with that token even when a checkout remote uses SSH, so a deploy
never falls back to the operator's personal git credentials.
"""

from __future__ import annotations

import base64
import json
import os
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Callable, Dict, Mapping, Optional, Sequence, Tuple

from config import OPENBAO_PATH

DEFAULT_API_URL = "https://api.github.com"


class HelperError(RuntimeError):
    pass


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def load_app_credentials(
    path: str = OPENBAO_PATH,
    runner: Optional[Callable[[str], str]] = None,
    env: Optional[Mapping[str, str]] = None,
) -> Tuple[str, str]:
    if not isinstance(path, str) or not path.startswith("secret/"):
        raise HelperError("invalid OpenBao path")
    if runner is None:
        try:
            out = subprocess.run(
                ["bao", "kv", "get", "-format=json", path],
                capture_output=True,
                text=True,
                timeout=30,
                check=False,
                env=dict(env) if env is not None else None,
            )
        except FileNotFoundError:
            raise HelperError(
                "bao is not on PATH; run bao login -no-print and enter the Nix shell"
            ) from None
        if out.returncode != 0:
            raise HelperError(
                "OpenBao credential is unavailable; run bao login -no-print first"
            )
        raw = out.stdout
    else:
        raw = runner(path)
    try:
        payload = json.loads(raw)
    except (TypeError, ValueError):
        raise HelperError("OpenBao credential response is invalid") from None
    data = payload.get("data", {}).get("data", {}) if isinstance(payload, dict) else {}
    app_id = str(data.get("app_id", "")).strip()
    private_key = data.get("github_app_pem", "")
    if not app_id.isdigit():
        raise HelperError("OpenBao app_id is missing or invalid")
    if not isinstance(private_key, str) or "PRIVATE KEY" not in private_key:
        raise HelperError("OpenBao github_app_pem is missing or invalid")
    return app_id, private_key


def _openssl_sign(private_key_pem: str, signing_input: bytes) -> bytes:
    if shutil.which("openssl") is None:
        raise HelperError("openssl is required to sign the GitHub App assertion")
    handle = tempfile.NamedTemporaryFile(
        "w", prefix="alpha-deploy-app-key-", suffix=".pem", delete=False
    )
    path = Path(handle.name)
    try:
        handle.write(private_key_pem)
        handle.close()
        os.chmod(path, 0o600)
        done = subprocess.run(
            ["openssl", "dgst", "-sha256", "-sign", str(path)],
            input=signing_input,
            capture_output=True,
            timeout=30,
            check=False,
        )
    except OSError:
        raise HelperError("could not sign GitHub App assertion") from None
    finally:
        try:
            path.unlink()
        except OSError:
            pass
    if done.returncode != 0:
        raise HelperError("could not sign GitHub App assertion")
    return done.stdout


def create_app_jwt(
    app_id: str,
    private_key_pem: str,
    now: Optional[int] = None,
    signer: Optional[Callable[[str, bytes], bytes]] = None,
) -> str:
    if not isinstance(app_id, str) or not app_id.isdigit():
        raise HelperError("invalid GitHub App id")
    if not isinstance(private_key_pem, str) or "PRIVATE KEY" not in private_key_pem:
        raise HelperError("invalid GitHub App private key")
    now = int(time.time() if now is None else now)
    header = _b64url(
        json.dumps({"alg": "RS256", "typ": "JWT"}, separators=(",", ":")).encode()
    )
    payload = _b64url(
        json.dumps(
            {"iat": now - 60, "exp": now + 540, "iss": app_id},
            separators=(",", ":"),
        ).encode()
    )
    signing_input = (header + "." + payload).encode("ascii")
    signature = (signer or _openssl_sign)(private_key_pem, signing_input)
    return signing_input.decode("ascii") + "." + _b64url(signature)


def github_request(
    method: str,
    path: str,
    token: str,
    body=None,
    api_url: str = DEFAULT_API_URL,
) -> Dict:
    url = path if path.startswith("http") else api_url.rstrip("/") + path
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "alpha-deploy-cli",
        "Authorization": "Bearer " + token,
    }
    if data is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = response.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        raise HelperError("GitHub API error: " + str(exc.code)) from None
    except (urllib.error.URLError, OSError, TimeoutError):
        raise HelperError("GitHub API is unavailable") from None
    if not payload:
        return {}
    try:
        return json.loads(payload)
    except ValueError:
        raise HelperError("GitHub API returned invalid JSON") from None


def find_installation_id(
    repo: str,
    jwt: str,
    api_url: str = DEFAULT_API_URL,
    request: Optional[Callable[..., Dict]] = None,
) -> str:
    if not isinstance(repo, str) or repo.count("/") != 1:
        raise HelperError("invalid repository name")
    call = request or github_request
    result = call(
        "GET",
        "/repos/" + repo + "/installation",
        token=jwt,
        api_url=api_url,
    )
    if not isinstance(result, dict):
        raise HelperError("GitHub App installation response is invalid")
    installation_id = result.get("id")
    if not isinstance(installation_id, int) or isinstance(installation_id, bool):
        raise HelperError("GitHub App is not installed on " + repo)
    return str(installation_id)


def mint_installation_token(
    jwt: str,
    installation_id: str,
    api_url: str = DEFAULT_API_URL,
    request: Optional[Callable[..., Dict]] = None,
) -> str:
    if not isinstance(installation_id, str) or not installation_id.isdigit():
        raise HelperError("invalid GitHub App installation id")
    call = request or github_request
    result = call(
        "POST",
        "/app/installations/" + installation_id + "/access_tokens",
        token=jwt,
        body={},
        api_url=api_url,
    )
    token = result.get("token") if isinstance(result, dict) else None
    if not isinstance(token, str) or not token.startswith("ghs_") or len(token) < 12:
        raise HelperError("GitHub App token response was not an installation token")
    return token


def token_for_repo(
    repo: str,
    credentials: Tuple[str, str],
    api_url: str = DEFAULT_API_URL,
    request: Optional[Callable[..., Dict]] = None,
    signer: Optional[Callable[[str, bytes], bytes]] = None,
) -> str:
    app_id, private_key = credentials
    jwt = create_app_jwt(app_id, private_key, signer=signer)
    installation_id = find_installation_id(repo, jwt, api_url=api_url, request=request)
    return mint_installation_token(jwt, installation_id, api_url=api_url, request=request)


def command_env(
    token: str, base_env: Optional[Mapping[str, str]] = None
) -> Dict[str, str]:
    if not isinstance(token, str) or not token.startswith("ghs_"):
        raise HelperError("invalid installation token")
    env = dict(os.environ if base_env is None else base_env)
    env["GH_TOKEN"] = token
    env["GITHUB_TOKEN"] = token
    env["GH_PROMPT_DISABLED"] = "1"
    env["GIT_TERMINAL_PROMPT"] = "0"
    credentials = base64.b64encode(
        ("x-access-token:" + token).encode("ascii")
    ).decode("ascii")
    entries = [
        ("http.extraHeader", "Authorization: Basic " + credentials),
        ("url.https://github.com/.insteadOf", "git@github.com:"),
        ("url.https://github.com/.insteadOf", "ssh://git@github.com/"),
    ]
    env["GIT_CONFIG_COUNT"] = str(len(entries))
    for index, (key, value) in enumerate(entries):
        env["GIT_CONFIG_KEY_%d" % index] = key
        env["GIT_CONFIG_VALUE_%d" % index] = value
    return env


class AppClient:
    """Mint and cache tokens for the repositories this run needs."""

    def __init__(
        self,
        base_env: Optional[Mapping[str, str]] = None,
        openbao_path: str = OPENBAO_PATH,
        api_url: str = DEFAULT_API_URL,
        credentials_loader: Optional[Callable[[], Tuple[str, str]]] = None,
    ):
        self.base_env = dict(base_env if base_env is not None else os.environ)
        self.openbao_path = openbao_path
        self.api_url = api_url
        self._credentials_loader = credentials_loader
        self._credentials: Optional[Tuple[str, str]] = None
        self._tokens: Dict[str, str] = {}

    def credentials(self) -> Tuple[str, str]:
        if self._credentials is None:
            if self._credentials_loader is None:
                self._credentials = load_app_credentials(
                    self.openbao_path, env=self.base_env
                )
            else:
                self._credentials = self._credentials_loader()
        return self._credentials

    def token(self, repo: str) -> str:
        if repo not in self._tokens:
            self._tokens[repo] = token_for_repo(
                repo, self.credentials(), api_url=self.api_url
            )
        return self._tokens[repo]

    def env(self, repo: str) -> Dict[str, str]:
        return command_env(self.token(repo), self.base_env)
