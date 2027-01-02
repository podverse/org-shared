#!/usr/bin/env python3
"""Deterministic operator-only alpha deploy engine.

Run it through the operator-only host wrapper `scripts/alpha-deploy/run-alpha-deploy.sh`
(see docs/ALPHA-DEPLOY.md). Agents are hard-denied from invoking this engine.

Usage:
  scripts/alpha-deploy/run-alpha-deploy.sh preflight [--product podverse|metaboost]... [--json]
  scripts/alpha-deploy/run-alpha-deploy.sh prepare-notes --product podverse|metaboost
  scripts/alpha-deploy/run-alpha-deploy.sh stitch-notes --product podverse|metaboost [--worktree PATH] [--dry-run]
  scripts/alpha-deploy/run-alpha-deploy.sh ship [--product ...] [--notes-worktree product=path]... [--dry-run]
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from command import Runner
from config import PRODUCTS, PRODUCT_ORDER, products_for
from github_app import AppClient
from log_writer import RunLog
from preflight import format_preflight, run_preflight
from release_notes import ReleaseNotesError, stitch_release_notes
from ship import Deployer, run_ship


def parse_products(values):
    if not values:
        return [PRODUCTS[name] for name in PRODUCT_ORDER]
    return products_for(values)


def parse_notes_worktrees(values):
    result = {}
    for value in values or []:
        if "=" not in value:
            raise SystemExit("--notes-worktree must be product=path")
        name, path = value.split("=", 1)
        if name not in PRODUCTS:
            raise SystemExit("unknown product in --notes-worktree: %s" % name)
        result[name] = Path(path).resolve()
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    pre = sub.add_parser("preflight", help="read-only checks for both products")
    pre.add_argument("--product", action="append", choices=list(PRODUCT_ORDER))
    pre.add_argument("--json", action="store_true")
    pre.add_argument("--log", help="explicit log path")
    pre.add_argument("--skip-external", action="store_true", help="skip npm package checks")
    pre.add_argument("--no-preflight", action="store_true", help=argparse.SUPPRESS)

    notes = sub.add_parser(
        "prepare-notes", help="create a develop worktree under worktrees/ for release notes"
    )
    notes.add_argument("--product", required=True, choices=list(PRODUCT_ORDER))
    notes.add_argument("--dry-run", action="store_true")

    stitch = sub.add_parser(
        "stitch-notes",
        help="deterministically stitch structured scratchpad fragments into release notes",
    )
    stitch.add_argument("--product", required=True, choices=list(PRODUCT_ORDER))
    stitch.add_argument(
        "--worktree",
        help="product checkout/worktree to edit (default: product checkout path)",
    )
    stitch.add_argument("--dry-run", action="store_true")

    ship = sub.add_parser("ship", help="run the deterministic alpha deploy pipeline")
    ship.add_argument("--product", action="append", choices=list(PRODUCT_ORDER))
    ship.add_argument(
        "--notes-worktree",
        action="append",
        default=[],
        metavar="PRODUCT=PATH",
        help="prepared release-notes worktree",
    )
    ship.add_argument("--dry-run", action="store_true")
    ship.add_argument("--log", help="explicit log path")
    ship.add_argument("--poll-interval", type=float, default=20.0)
    ship.add_argument("--workflow-timeout", type=float, default=3600.0)
    ship.add_argument("--pr-timeout", type=float, default=1800.0)

    args = parser.parse_args(argv)
    runner = Runner()
    app_client = AppClient(base_env=runner.base_env)

    if args.command == "preflight":
        log = RunLog(Path(args.log) if args.log else None)
        products = parse_products(args.product)
        report = run_preflight(
            products,
            runner=runner,
            app_client=app_client,
            log=log,
            check_external=not args.skip_external,
        )
        report["log_path"] = str(log.path)
        if args.json:
            print(json.dumps(report, indent=2, sort_keys=True, default=str))
        else:
            print(format_preflight(report))
            print("log: %s" % log.path)
        return 0

    if args.command == "prepare-notes":
        product = PRODUCTS[args.product]
        log = RunLog(prefix="prepare-notes")
        deployer = Deployer(runner, app_client, log, dry_run=args.dry_run)
        try:
            result = deployer.prepare_notes(product)
        except Exception:
            deployer.cleanup()
            raise
        result["log_path"] = str(log.path)
        print(json.dumps(result, indent=2, sort_keys=True, default=str))
        return 0

    if args.command == "stitch-notes":
        product = PRODUCTS[args.product]
        root = Path(args.worktree).resolve() if args.worktree else product.repo_path
        try:
            result = stitch_release_notes(root, product.name, dry_run=args.dry_run)
        except ReleaseNotesError as exc:
            print("stitch-notes: %s" % exc, file=sys.stderr)
            return 1
        print(json.dumps(result, indent=2, sort_keys=True, default=str))
        return 0

    if args.command == "ship":
        log = RunLog(Path(args.log) if args.log else None, echo=True)
        print("alpha-deploy ship log: %s" % log.path, file=sys.stderr, flush=True)
        products = parse_products(args.product)
        notes = parse_notes_worktrees(args.notes_worktree)
        result = run_ship(
            products,
            runner=runner,
            app_client=app_client,
            log=log,
            dry_run=args.dry_run,
            notes_worktrees=notes,
            poll_interval=args.poll_interval,
            workflow_timeout=args.workflow_timeout,
            pr_timeout=args.pr_timeout,
        )
        print(json.dumps(result, indent=2, sort_keys=True, default=str))
        statuses = [entry.get("status") for entry in result.get("products", {}).values()]
        return 0 if all(status in ("deployed", "skipped") for status in statuses) else 1

    return 2


if __name__ == "__main__":
    sys.exit(main())
