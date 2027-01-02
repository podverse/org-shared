#!/usr/bin/env python3
"""Tests for deterministic release-note fragment parsing and stitching."""

from __future__ import annotations

import io
import json
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import cli  # noqa: E402
import preflight  # noqa: E402
import release_notes  # noqa: E402
import ship  # noqa: E402
from command import Result  # noqa: E402
from config import PRODUCTS  # noqa: E402


PODVERSE_STRUCTURED = """---
order: 20
audiences: github, web
category: added
---

## Playlist tags

- Playlist owners can save tags on create and edit.
"""


def write_repo(root: Path, version: str = "1.2.3", notes=None, fragments=None):
    (root / "package.json").write_text(
        json.dumps({"version": version}), encoding="utf-8"
    )
    (root / "release-notes/scratchpad").mkdir(parents=True, exist_ok=True)
    (root / "release-notes/scratchpad/README.md").write_text(
        "# Scratchpad README\n", encoding="utf-8"
    )
    for rel, text in (notes or {}).items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    for name, text in (fragments or {}).items():
        path = root / "release-notes/scratchpad" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")


def podverse_notes(github="- Existing GitHub bullet.\n", web="- Existing web bullet.\n", mobile="- Existing mobile bullet.\n"):
    return {
        "release-notes/1.2.3.md": github,
        "release-notes/web/1.2.3.md": web,
        "release-notes/mobile/1.2.3.md": mobile,
    }


class FragmentParserTest(unittest.TestCase):
    def test_frontmatter_defaults_and_entry_overrides(self):
        text = """---
order: 20
audiences: github, web
category: added
---

## First entry

- Plain bullet goes to both audiences.

## Second entry

Order: 10
Audiences: github, mobile
Category: fixed

### GitHub
- GitHub-specific first line
  and continuation.

### Mobile
- Mobile-specific bullet.

## Internal cleanup
Audiences: none
Category: changed
- Refactor with no note.
"""
        entries = release_notes.parse_fragment_text(text, "podverse", "frag.md")
        self.assertEqual(len(entries), 3)
        first = entries[0]
        self.assertEqual((first.order, first.category), (20, "added"))
        self.assertEqual(
            first.bullets,
            {
                "github": ["Plain bullet goes to both audiences."],
                "web": ["Plain bullet goes to both audiences."],
            },
        )
        second = entries[1]
        self.assertEqual((second.order, second.category), (10, "fixed"))
        self.assertEqual(
            second.bullets,
            {
                "github": ["GitHub-specific first line and continuation."],
                "mobile": ["Mobile-specific bullet."],
            },
        )
        third = entries[2]
        self.assertTrue(third.internal_only)
        self.assertEqual(third.bullets, {})

    def test_audience_sections_replace_default_audiences(self):
        text = """---
audiences: github, web
---

## Web and mobile only

### Web
- Web bullet.

### Mobile
- Mobile bullet.
"""
        entries = release_notes.parse_fragment_text(text, "podverse", "frag.md")
        self.assertEqual(
            entries[0].bullets,
            {"web": ["Web bullet."], "mobile": ["Mobile bullet."]},
        )

    def test_metaboost_rejects_web_or_mobile_targets(self):
        with self.assertRaisesRegex(
            release_notes.ReleaseNotesError,
            "not published by metaboost",
        ):
            release_notes.parse_fragment_text(
                "---\naudiences: web\n---\n\n- Web bullet.\n",
                "metaboost",
                "frag.md",
            )
        with self.assertRaisesRegex(
            release_notes.ReleaseNotesError,
            "not valid for metaboost",
        ):
            release_notes.parse_fragment_text(
                "---\naudiences: github\n---\n\n### Mobile\n- Mobile bullet.\n",
                "metaboost",
                "frag.md",
            )

    def test_free_form_fragment_fails_actionably(self):
        with self.assertRaises(release_notes.ReleaseNotesError) as raised:
            release_notes.parse_fragment_text(
                "## Legacy entry\n\n- Surfaces: api\n- Change: did a thing\n",
                "podverse",
                "release-notes/scratchpad/feature-x.md",
            )
        message = str(raised.exception)
        self.assertIn("Legacy/free-form scratchpad fragment", message)
        self.assertIn("structured fragment format", message)
        self.assertIn("abcreleasenotes", message)
        self.assertIn("--notes-worktree", message)
        self.assertIn("No files were changed", message)

    def test_invalid_frontmatter_and_metadata_fail_clearly(self):
        cases = [
            ("---\naudiences: github\n- missing close\n", "no closing"),
            ("---\nunknown: value\n---\n- x\n", "unknown frontmatter key"),
            ("---\ncategory: nope\n---\n- x\n", "unknown category"),
            ("---\naudiences: github\n---\n- x\nOrder: nope\n", "unrecognized"),
            ("---\naudiences: github\n---\n\nOrder: x\n- x\n", "order must be an integer"),
            ("---\naudiences: github\n---\n\n- x\n\n### Unknown\n- y\n", "unknown audience section"),
            ("---\n---\n\n## Empty\n", "no audience target"),
        ]
        for text, expected in cases:
            with self.subTest(expected=expected):
                with self.assertRaises(release_notes.ReleaseNotesError) as raised:
                    release_notes.parse_fragment_text(text, "podverse", "frag.md")
                self.assertIn(expected, str(raised.exception))


class StitchReleaseNotesTest(unittest.TestCase):
    def test_orders_merges_existing_and_deletes_consumed_fragments(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            existing = "- Existing first line\n  with continuation.\n- Existing second.\n"
            write_repo(
                root,
                notes=podverse_notes(
                    github=existing,
                    web="- Existing web.\n",
                    mobile="- Existing mobile.\n",
                ),
                fragments={
                    "feature-a.md": """---
order: 20
audiences: github, web
category: fixed
---

- Later fixed bullet.
""",
                    "feature-b.md": """---
order: 10
audiences: github, web
category: added
---

- Earlier added bullet.
""",
                },
            )
            result = release_notes.stitch_release_notes(root, "podverse")
            self.assertEqual(result["status"], "stitched")
            github = (root / "release-notes/1.2.3.md").read_text()
            self.assertTrue(github.startswith(existing))
            self.assertLess(
                github.index("Earlier added bullet"),
                github.index("Later fixed bullet"),
            )
            web = (root / "release-notes/web/1.2.3.md").read_text()
            self.assertTrue(web.startswith("- Existing web.\n"))
            self.assertIn("Earlier added bullet", web)
            self.assertEqual(
                sorted(result["fragments_deleted"]),
                [
                    "release-notes/scratchpad/feature-a.md",
                    "release-notes/scratchpad/feature-b.md",
                ],
            )
            self.assertFalse((root / "release-notes/scratchpad/feature-a.md").exists())
            self.assertFalse((root / "release-notes/scratchpad/feature-b.md").exists())
            self.assertTrue((root / "release-notes/scratchpad/README.md").exists())

    def test_category_and_path_break_order_ties_deterministically(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_repo(
                root,
                notes=podverse_notes(),
                fragments={
                    "z.md": """---
order: 10
audiences: github
category: fixed
---

- Fixed bullet.
""",
                    "a.md": """---
order: 10
audiences: github
category: added
---

- Added bullet.
""",
                    "m.md": """---
order: 10
audiences: github
category: added
---

- Second added bullet.
""",
                },
            )
            release_notes.stitch_release_notes(root, "podverse")
            text = (root / "release-notes/1.2.3.md").read_text()
            self.assertLess(text.index("Added bullet."), text.index("Second added bullet."))
            self.assertLess(text.index("Second added bullet."), text.index("Fixed bullet."))

    def test_reordering_order_numbers_changes_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_repo(
                root,
                notes=podverse_notes(),
                fragments={
                    "a.md": "---\norder: 20\naudiences: github\n---\n\n- A.\n",
                    "b.md": "---\norder: 10\naudiences: github\n---\n\n- B.\n",
                },
            )
            release_notes.stitch_release_notes(root, "podverse")
            first = (root / "release-notes/1.2.3.md").read_text()
            self.assertLess(first.index("- B."), first.index("- A."))

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_repo(
                root,
                notes=podverse_notes(),
                fragments={
                    "a.md": "---\norder: 5\naudiences: github\n---\n\n- A.\n",
                    "b.md": "---\norder: 10\naudiences: github\n---\n\n- B.\n",
                },
            )
            release_notes.stitch_release_notes(root, "podverse")
            second = (root / "release-notes/1.2.3.md").read_text()
            self.assertLess(second.index("- A."), second.index("- B."))

    def test_multiple_audience_targets_and_internal_only_entry(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            mobile_before = "- Existing mobile.\n"
            write_repo(
                root,
                notes=podverse_notes(mobile=mobile_before),
                fragments={
                    "feature-x.md": """---
audiences: github, web
---

- Shared bullet.

## Internal cleanup
Audiences: none
- Internal-only note.
""",
                },
            )
            result = release_notes.stitch_release_notes(root, "podverse")
            self.assertIn("Shared bullet.", (root / "release-notes/1.2.3.md").read_text())
            self.assertIn("Shared bullet.", (root / "release-notes/web/1.2.3.md").read_text())
            self.assertEqual(
                (root / "release-notes/mobile/1.2.3.md").read_text(), mobile_before
            )
            self.assertEqual(result["fragments_deleted"], ["release-notes/scratchpad/feature-x.md"])
            self.assertTrue(any(entry["internal_only"] for entry in result["entries"]))

    def test_duplicate_bullet_is_skipped(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_repo(
                root,
                notes=podverse_notes(github="- Same bullet.\n"),
                fragments={
                    "feature-x.md": "---\naudiences: github\n---\n\n- Same bullet.\n"
                },
            )
            result = release_notes.stitch_release_notes(root, "podverse")
            self.assertEqual(len(result["duplicates_skipped"]), 1)
            self.assertEqual((root / "release-notes/1.2.3.md").read_text(), "- Same bullet.\n")
            self.assertFalse((root / "release-notes/scratchpad/feature-x.md").exists())

    def test_over_bullet_limit_fails_without_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            six = "".join("- Existing %d.\n" % number for number in range(1, 7))
            write_repo(
                root,
                notes=podverse_notes(github=six),
                fragments={
                    "feature-x.md": "---\naudiences: github\n---\n\n- New bullet.\n"
                },
            )
            with self.assertRaises(release_notes.ReleaseNotesError) as raised:
                release_notes.stitch_release_notes(root, "podverse")
            message = str(raised.exception)
            self.assertIn("would have 7 bullets", message)
            self.assertIn("limit 6", message)
            self.assertIn("No files were changed", message)
            self.assertEqual((root / "release-notes/1.2.3.md").read_text(), six)
            self.assertTrue((root / "release-notes/scratchpad/feature-x.md").exists())

    def test_mobile_character_limit_fails_without_deleting(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            mobile = "- One.\n- Two.\n- Three.\n"
            long_bullet = "x" * 480
            write_repo(
                root,
                notes=podverse_notes(mobile=mobile),
                fragments={
                    "feature-x.md": "---\naudiences: mobile\n---\n\n- %s\n" % long_bullet
                },
            )
            with self.assertRaises(release_notes.ReleaseNotesError) as raised:
                release_notes.stitch_release_notes(root, "podverse")
            message = str(raised.exception)
            self.assertIn("characters (limit 500", message)
            self.assertIn("No files were changed", message)
            self.assertEqual((root / "release-notes/mobile/1.2.3.md").read_text(), mobile)
            self.assertTrue((root / "release-notes/scratchpad/feature-x.md").exists())

    def test_missing_required_notes_file_fails_without_changes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_repo(
                root,
                notes={"release-notes/1.2.3.md": "- Existing.\n"},
                fragments={
                    "feature-x.md": "---\naudiences: github\n---\n\n- New.\n"
                },
            )
            with self.assertRaises(release_notes.ReleaseNotesError) as raised:
                release_notes.stitch_release_notes(root, "podverse")
            self.assertIn("release-notes/web/1.2.3.md", str(raised.exception))
            self.assertTrue((root / "release-notes/scratchpad/feature-x.md").exists())

    def test_legacy_fragment_fails_without_partial_work(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            notes = podverse_notes()
            write_repo(
                root,
                notes=notes,
                fragments={
                    "feature-a.md": PODVERSE_STRUCTURED,
                    "feature-legacy.md": "No shipped product change.\n",
                },
            )
            with self.assertRaisesRegex(
                release_notes.ReleaseNotesError, "Legacy/free-form"
            ):
                release_notes.stitch_release_notes(root, "podverse")
            self.assertEqual((root / "release-notes/1.2.3.md").read_text(), notes["release-notes/1.2.3.md"])
            self.assertTrue((root / "release-notes/scratchpad/feature-a.md").exists())
            self.assertTrue((root / "release-notes/scratchpad/feature-legacy.md").exists())

    def test_legacy_scratchpad_md_fails_but_metaboost_description_is_ignored(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_repo(
                root,
                version="0.1.16",
                notes={"release-notes/0.1.16.md": "- Existing.\n"},
                fragments={
                    "feature-x.md": "---\naudiences: github\n---\n\n- New.\n"
                },
            )
            legacy = root / "release-notes/scratchpad.md"
            legacy.write_text("Unreleased change entries.\n", encoding="utf-8")
            with self.assertRaisesRegex(
                release_notes.ReleaseNotesError, "Legacy/free-form scratchpad file"
            ):
                release_notes.stitch_release_notes(root, "metaboost")
            self.assertTrue((root / "release-notes/scratchpad/feature-x.md").exists())

            legacy.write_text(
                release_notes.METABOOST_LEGACY_DESCRIPTION + "\n", encoding="utf-8"
            )
            result = release_notes.stitch_release_notes(root, "metaboost")
            self.assertIn("New.", (root / "release-notes/0.1.16.md").read_text())
            self.assertEqual(result["fragments_deleted"], ["release-notes/scratchpad/feature-x.md"])
            self.assertTrue(legacy.exists())

    def test_dry_run_plans_without_writing_or_deleting(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            notes = podverse_notes()
            write_repo(
                root,
                notes=notes,
                fragments={"feature-x.md": PODVERSE_STRUCTURED},
            )
            result = release_notes.stitch_release_notes(root, "podverse", dry_run=True)
            self.assertEqual(result["status"], "dry-run")
            self.assertEqual(result["files_written"], [])
            self.assertEqual(result["fragments_deleted"], [])
            self.assertEqual(
                sorted(result["planned_files"]),
                ["release-notes/1.2.3.md", "release-notes/web/1.2.3.md"],
            )
            self.assertEqual(result["planned_fragments"], ["release-notes/scratchpad/feature-x.md"])
            self.assertEqual((root / "release-notes/1.2.3.md").read_text(), notes["release-notes/1.2.3.md"])
            self.assertTrue((root / "release-notes/scratchpad/feature-x.md").exists())

    def test_write_failure_does_not_delete_fragments(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_repo(
                root,
                notes=podverse_notes(),
                fragments={"feature-x.md": PODVERSE_STRUCTURED},
            )
            with mock.patch.object(
                release_notes, "_atomic_write", side_effect=OSError("disk full")
            ):
                with self.assertRaises(OSError):
                    release_notes.stitch_release_notes(root, "podverse")
            self.assertTrue((root / "release-notes/scratchpad/feature-x.md").exists())
            self.assertEqual(
                (root / "release-notes/1.2.3.md").read_text(),
                "- Existing GitHub bullet.\n",
            )

    def test_nothing_to_stitch_when_scratchpad_has_only_readme(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_repo(root, notes=podverse_notes())
            result = release_notes.stitch_release_notes(root, "podverse")
            self.assertEqual(result["status"], "nothing-to-stitch")
            self.assertEqual(result["files_written"], [])


class ReleaseInfoClassificationTest(unittest.TestCase):
    class Runner:
        base_env = {"PATH": "/usr/bin:/bin"}

        def __init__(self, files):
            self.files = files

        def run(self, argv, **kwargs):
            command = [str(part) for part in argv]
            joined = " ".join(command)
            if "show origin/develop:package.json" in joined:
                return Result(0, json.dumps({"version": "0.1.16"}), "")
            if "ls-tree -r --name-only origin/develop -- release-notes/scratchpad" in joined:
                paths = [p for p in self.files if p.startswith("release-notes/scratchpad/")]
                return Result(0, "\n".join(paths) + ("\n" if paths else ""), "")
            if " show origin/develop:" in joined:
                path = joined.split("show origin/develop:", 1)[1].split()[0]
                return Result(0, self.files.get(path, ""), "")
            return Result(0, "", "")

    def test_release_info_classifies_structured_legacy_and_invalid(self):
        structured = "---\naudiences: github\n---\n\n- New.\n"
        runner = self.Runner(
            {
                "release-notes/scratchpad/feature-good.md": structured,
                "release-notes/scratchpad/feature-legacy.md": "Free form.\n",
                "release-notes/scratchpad/feature-bad.md": "---\nbad\n- no\n",
                "release-notes/scratchpad/README.md": "# readme\n",
                "release-notes/0.1.16.md": "- Existing.\n",
            }
        )
        info = preflight._release_info(runner, PRODUCTS["metaboost"])
        self.assertEqual(
            info["structured_scratchpad_entries"],
            ["release-notes/scratchpad/feature-good.md"],
        )
        self.assertEqual(
            info["legacy_scratchpad_entries"],
            ["release-notes/scratchpad/feature-legacy.md"],
        )
        self.assertEqual(
            info["invalid_scratchpad_entries"],
            ["release-notes/scratchpad/feature-bad.md"],
        )
        self.assertTrue(info["notes_needed"])


class FakeResultRunner:
    base_env = {"PATH": "/usr/bin:/bin"}

    def run(self, argv, cwd=None, env=None, check=True, input_text=None, timeout=None, shell=False):
        joined = " ".join(str(part) for part in argv)
        if "rev-parse origin/develop" in joined or "rev-parse HEAD" in joined:
            return Result(0, "abc123\n", "")
        return Result(0, "", "")


class FakeApp:
    def env(self, repo):
        return {"PATH": "/usr/bin:/bin", "GIT_TERMINAL_PROMPT": "0", "GH_PROMPT_DISABLED": "1"}


class ShipIntegrationTest(unittest.TestCase):
    def _clear_entry(self, **release_overrides):
        release = {
            "notes_needed": True,
            "notes_file": "release-notes/0.1.16.md",
            "missing_notes": [],
            "structured_scratchpad_entries": [],
            "legacy_scratchpad_entries": [],
            "invalid_scratchpad_entries": [],
        }
        release.update(release_overrides)
        return {
            "status": "clear",
            "display": "MetaBoost",
            "pin": {"tag": "0.1.15-staging.1"},
            "release": release,
            "migrations": {},
        }

    def test_ship_stops_on_legacy_fragment_before_creating_worktree(self):
        log = mock.Mock()
        deployer = ship.Deployer(FakeResultRunner(), FakeApp(), log)
        with mock.patch.object(deployer, "add_worktree") as add_worktree:
            with self.assertRaises(ship.ShipStop) as raised:
                deployer.ship_product(
                    PRODUCTS["metaboost"],
                    self._clear_entry(
                        legacy_scratchpad_entries=[
                            "release-notes/scratchpad/feature-legacy.md"
                        ]
                    ),
                )
        add_worktree.assert_not_called()
        message = str(raised.exception)
        self.assertIn("legacy/free-form", message)
        self.assertIn("--notes-worktree metaboost=<path>", message)

    def test_ship_auto_stitches_structured_fragments(self):
        with tempfile.TemporaryDirectory() as tmp:
            worktree = Path(tmp)
            write_repo(
                worktree,
                version="0.1.16",
                notes={"release-notes/0.1.16.md": "- Existing bullet.\n"},
                fragments={
                    "feature-x.md": "---\norder: 10\naudiences: github\n---\n\n- New stitched bullet.\n"
                },
            )
            deployer = ship.Deployer(FakeResultRunner(), FakeApp(), mock.Mock())
            deployer.git = mock.Mock(
                side_effect=lambda *args, **kwargs: Result(0, "abc123\n" if "rev-parse" in " ".join(map(str, args)) else "", "")
            )
            deployer.add_worktree = mock.Mock(return_value=worktree)
            deployer._validate_notes_worktree = mock.Mock()
            deployer._lint_and_audit = mock.Mock()
            deployer._sync_staging = mock.Mock(return_value=("abc123", "0.1.16-staging.9"))
            deployer._pin_gitops = mock.Mock(return_value=("pincommit", "https://example/pr/1"))
            deployer._cluster_phase = mock.Mock(return_value={"smoke": {}, "cronjobs": {}})
            with mock.patch.object(
                ship,
                "analyze_env",
                return_value={"status": "clear", "clauses": [], "blockers": [], "mechanical_edits": []},
            ):
                result = deployer.ship_product(
                    PRODUCTS["metaboost"],
                    self._clear_entry(
                        structured_scratchpad_entries=[
                            "release-notes/scratchpad/feature-x.md"
                        ]
                    ),
                )
            self.assertEqual(result["status"], "deployed")
            deployer.add_worktree.assert_called_once()
            deployer._validate_notes_worktree.assert_called_once_with(
                PRODUCTS["metaboost"], worktree
            )
            self.assertIn(
                "New stitched bullet.",
                (worktree / "release-notes/0.1.16.md").read_text(),
            )
            self.assertFalse((worktree / "release-notes/scratchpad/feature-x.md").exists())

    def test_ship_manual_notes_worktree_override_skips_auto_stitch(self):
        with tempfile.TemporaryDirectory() as tmp:
            worktree = Path(tmp)
            write_repo(
                worktree,
                version="0.1.16",
                notes={"release-notes/0.1.16.md": "- Manual bullet.\n"},
                fragments={
                    "feature-x.md": "---\naudiences: github\n---\n\n- Structured bullet.\n"
                },
            )
            deployer = ship.Deployer(FakeResultRunner(), FakeApp(), mock.Mock())
            deployer.git = mock.Mock(
                side_effect=lambda *args, **kwargs: Result(0, "abc123\n" if "rev-parse" in " ".join(map(str, args)) else "", "")
            )
            deployer._validate_notes_worktree = mock.Mock()
            deployer._lint_and_audit = mock.Mock()
            deployer._sync_staging = mock.Mock(return_value=("abc123", "0.1.16-staging.9"))
            deployer._pin_gitops = mock.Mock(return_value=("pincommit", "https://example/pr/1"))
            deployer._cluster_phase = mock.Mock(return_value={"smoke": {}, "cronjobs": {}})
            with mock.patch.object(
                ship,
                "analyze_env",
                return_value={"status": "clear", "clauses": [], "blockers": [], "mechanical_edits": []},
            ):
                deployer.ship_product(
                    PRODUCTS["metaboost"],
                    self._clear_entry(),
                    notes_worktree=worktree,
                )
            self.assertTrue((worktree / "release-notes/scratchpad/feature-x.md").exists())
            self.assertIn(
                "- Structured bullet.",
                (worktree / "release-notes/scratchpad/feature-x.md").read_text(),
            )


class StitchCliTest(unittest.TestCase):
    def test_cli_stitch_notes_dry_run_and_failure_exit_codes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_repo(
                root,
                notes=podverse_notes(),
                fragments={"feature-x.md": PODVERSE_STRUCTURED},
            )
            out = io.StringIO()
            with mock.patch.object(cli, "Runner", return_value=mock.Mock()), mock.patch.object(
                cli, "AppClient", return_value=mock.Mock()
            ), redirect_stdout(out):
                code = cli.main(
                    [
                        "stitch-notes",
                        "--product",
                        "podverse",
                        "--worktree",
                        str(root),
                        "--dry-run",
                    ]
                )
            self.assertEqual(code, 0)
            payload = json.loads(out.getvalue())
            self.assertEqual(payload["status"], "dry-run")
            self.assertTrue((root / "release-notes/scratchpad/feature-x.md").exists())

            (root / "release-notes/scratchpad/feature-legacy.md").write_text(
                "Free form.\n", encoding="utf-8"
            )
            err = io.StringIO()
            with mock.patch.object(cli, "Runner", return_value=mock.Mock()), mock.patch.object(
                cli, "AppClient", return_value=mock.Mock()
            ), redirect_stderr(err):
                code = cli.main(
                    [
                        "stitch-notes",
                        "--product",
                        "podverse",
                        "--worktree",
                        str(root),
                        "--dry-run",
                    ]
                )
            self.assertEqual(code, 1)
            self.assertIn("Legacy/free-form", err.getvalue())


if __name__ == "__main__":
    unittest.main()
