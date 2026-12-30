"""Static configuration for the alpha deploy CLI."""

from __future__ import annotations

import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, Tuple

ORG_SHARED_ROOT = Path(__file__).resolve().parents[2]


def _git_stdout(repo: Path, *args: str):
    try:
        result = subprocess.run(
            ["git", "-C", str(repo), *args],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    if result.returncode != 0:
        return None
    output = result.stdout.strip()
    return output or None


def _primary_checkout_root(repo: Path) -> Path:
    common = _git_stdout(repo, "rev-parse", "--path-format=absolute", "--git-common-dir")
    if common:
        common_path = Path(common).resolve()
        if common_path.name == ".git":
            return common_path.parent
    superproject = _git_stdout(repo, "rev-parse", "--show-superproject-working-tree")
    if superproject:
        return _primary_checkout_root(Path(superproject))
    return repo.resolve()


def _repos_root() -> Path:
    primary = _primary_checkout_root(ORG_SHARED_ROOT)
    return primary.parent


REPOS_ROOT = _repos_root()
WORKTREES_ROOT = REPOS_ROOT / "worktrees"
WORKSPACES_ROOT = REPOS_ROOT / "workspaces"
LOG_ROOT = Path("/tmp/abcpodversemetaboostalphadeploy")
OPENBAO_PATH = "secret/infra/github/alpha-deploy"
MIN_OPENBAO_TTL_SECONDS = 15 * 60


@dataclass(frozen=True)
class Product:
    name: str
    display: str
    repo: str
    repo_dir: str
    gitops_repo: str
    gitops_dir: str
    gitops_app_dir: str
    namespace: str
    base_repo_slug: str
    pin_branch: str
    version_contract_script: str
    db_pod: str
    db_secret: str
    db_management_secret_key: str
    bootstrap_cronjob: str
    migrate_app_cronjob: str
    migrate_management_cronjob: str
    ops_apps: Tuple[str, ...]
    public_apps: Tuple[str, ...]
    smoke_urls: Tuple[str, ...]
    has_mobile: bool
    release_notes_paths: Tuple[str, ...]
    package_lock_paths: Tuple[str, ...]
    partytime_dependency: bool

    @property
    def repo_path(self) -> Path:
        return REPOS_ROOT / self.repo_dir

    @property
    def gitops_path(self) -> Path:
        return REPOS_ROOT / self.gitops_dir


PODVERSE = Product(
    name="podverse",
    display="Podverse",
    repo="podverse/podverse",
    repo_dir="podverse",
    gitops_repo="podverse/k.podcastdj.com",
    gitops_dir="k.podcastdj.com",
    gitops_app_dir="apps/podverse-alpha",
    namespace="podverse-alpha",
    base_repo_slug="podverse/podverse",
    pin_branch="chore/pin-podverse-alpha",
    version_contract_script="scripts/check_podverse_alpha_version_contract.sh",
    db_pod="podverse-db-0",
    db_secret="podverse-management-db-opaque",
    db_management_secret_key="DB_MANAGEMENT_NAME",
    bootstrap_cronjob="ops-db-verify-bootstrap-contract",
    migrate_app_cronjob="ops-db-migrate-app",
    migrate_management_cronjob="ops-db-migrate-management",
    ops_apps=("podverse-alpha-db", "podverse-alpha-ops"),
    public_apps=(
        "podverse-alpha-api",
        "podverse-alpha-management-api",
        "podverse-alpha-web",
        "podverse-alpha-management-web",
    ),
    smoke_urls=(
        "https://alpha.podcastdj.com/",
        "https://api-alpha.podcastdj.com/api/v2/",
        "https://management.alpha.podcastdj.com/",
        "https://management-api.alpha.podcastdj.com/",
    ),
    has_mobile=True,
    release_notes_paths=("release-notes", "release-notes/mobile", "release-notes/web"),
    package_lock_paths=("package-lock.json", "apps/mobile/package-lock.json"),
    partytime_dependency=True,
)

METABOOST = Product(
    name="metaboost",
    display="MetaBoost",
    repo="podverse/metaboost",
    repo_dir="metaboost",
    gitops_repo="podverse/metaboost.cc",
    gitops_dir="metaboost.cc",
    gitops_app_dir="apps/metaboost-alpha",
    namespace="metaboost-alpha",
    base_repo_slug="podverse/metaboost",
    pin_branch="chore/pin-metaboost-alpha",
    version_contract_script="scripts/check_metaboost_alpha_version_contract.sh",
    db_pod="metaboost-db-0",
    db_secret="metaboost-db-secrets",
    db_management_secret_key="DB_MANAGEMENT_NAME",
    bootstrap_cronjob="metaboost-db-verify-bootstrap-contract",
    migrate_app_cronjob="metaboost-db-migrate-app",
    migrate_management_cronjob="metaboost-db-migrate-management",
    ops_apps=("metaboost-alpha-db", "metaboost-alpha-ops"),
    public_apps=(
        "metaboost-alpha-api",
        "metaboost-alpha-management-api",
        "metaboost-alpha-web",
        "metaboost-alpha-management-web",
    ),
    smoke_urls=(
        "https://alpha.metaboost.cc/",
        "https://api.alpha.metaboost.cc/",
        "https://management.alpha.metaboost.cc/",
        "https://management-api.alpha.metaboost.cc/",
    ),
    has_mobile=False,
    release_notes_paths=("release-notes",),
    package_lock_paths=("package-lock.json",),
    partytime_dependency=False,
)

PRODUCTS: Dict[str, Product] = {
    PODVERSE.name: PODVERSE,
    METABOOST.name: METABOOST,
}
PRODUCT_ORDER = (PODVERSE.name, METABOOST.name)


def products_for(args_products):
    if not args_products:
        return [PRODUCTS[name] for name in PRODUCT_ORDER]
    chosen = []
    for name in args_products:
        if name not in PRODUCTS:
            raise ValueError("unknown product: %s" % name)
        if PRODUCTS[name] not in chosen:
            chosen.append(PRODUCTS[name])
    return chosen
