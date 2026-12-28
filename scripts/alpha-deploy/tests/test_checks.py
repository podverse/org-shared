#!/usr/bin/env python3
"""Tests for alpha-deploy pure helpers."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from checks import (  # noqa: E402
    choose_staging_tag,
    classify_change_set,
    compute_pending_migrations,
    extract_apply_lines,
    format_pod_waiting_failure,
    is_placeholder_tag,
    parse_env_file,
    parse_git_diff_env_keys,
    parse_refs_from_git_grep,
    parse_required_keys,
    parse_smoke_status,
    parse_validation_diff_keys,
    pod_waiting_failure,
)


class ChecksTest(unittest.TestCase):
    def test_parse_refs(self):
        output = (
            "origin/main:apps/x/a.yaml: image?ref=5.6.0-staging.40\n"
            "origin/main:apps/x/b.yaml: other?ref=5.6.0-staging.40\n"
        )
        self.assertEqual(parse_refs_from_git_grep(output), ["5.6.0-staging.40"])

    def test_choose_staging_tag_picks_highest_and_rejects_placeholder(self):
        tags = [
            "5.6.0-staging.9",
            "5.6.0-staging.10",
            "5.6.1-staging.99",
            "5.6.0-staging.N",
        ]
        self.assertEqual(choose_staging_tag(tags, "5.6.0"), "5.6.0-staging.10")
        self.assertIsNone(choose_staging_tag(["5.6.0-staging.N"], "5.6.0"))
        self.assertTrue(is_placeholder_tag("5.6.0-staging.N"))
        self.assertFalse(is_placeholder_tag("5.6.0-staging.41"))

    def test_server_change_classification(self):
        paths = [
            "apps/api/src/index.ts",
            "apps/mobile/app.config.ts",
            "apps/web/e2e/foo.spec.ts",
            "packages/helpers/src/index.ts",
            "infra/k8s/base/api/source/api.env",
            "docs/readme.md",
            ".cursor/rules/x.mdc",
            "Dockerfile",
        ]
        result = classify_change_set(paths, has_mobile=True)
        self.assertIn("apps/api/src/index.ts", result["server"])
        self.assertIn("Dockerfile", result["server"])
        self.assertIn("apps/mobile/app.config.ts", result["mobile"])
        self.assertIn("apps/web/e2e/foo.spec.ts", result["ignored"])
        self.assertIn("docs/readme.md", result["ignored"])
        self.assertTrue(result["has_server"])

        docs = classify_change_set(["docs/a.md", ".cursor/rules/x.mdc"], has_mobile=True)
        self.assertTrue(docs["nothing"])

    def test_env_diff_parsing(self):
        diff = (
            "--- a/apps/api/.env.example\n"
            "+++ b/apps/api/.env.example\n"
            "@@ -1 +1,2 @@\n"
            " KEYVALDB_PORT=\"6379\"\n"
            "+KEYVALDB_DB=\"0\"\n"
            "-OLD_KEY=value\n"
        )
        keys = parse_git_diff_env_keys(diff)
        self.assertEqual(keys.get("KEYVALDB_DB"), "added")
        self.assertEqual(keys.get("OLD_KEY"), "removed")
        self.assertEqual(parse_required_keys("validateRequired('API_KEY', 'x')"), {"API_KEY"})
        self.assertEqual(
            parse_validation_diff_keys("+  validateRequired('NEW_KEY', 'x'),\n"), {"NEW_KEY"}
        )

    def test_env_file_parsing(self):
        text = 'A="1"\n# B=2\nC=hello\n'
        self.assertEqual(parse_env_file(text), {"A": "1", "C": "hello"})

    def test_pending_migrations_and_apply_lines(self):
        git_files = [
            "infra/k8s/base/ops/source/database/linear-migrations/app/0001.sql",
            "infra/k8s/base/ops/source/database/linear-migrations/app/0002.sql",
        ]
        pending = compute_pending_migrations(git_files, ["0001.sql"])
        self.assertEqual(pending, ["0002.sql"])
        log = "Linear migration run completed.\nAPPLY 0002.sql\n"
        self.assertEqual(extract_apply_lines(log), ["APPLY 0002.sql"])

    def test_smoke_status(self):
        self.assertTrue(parse_smoke_status(["200", "200"]))
        self.assertFalse(parse_smoke_status(["200", "ERR"]))
        self.assertFalse(parse_smoke_status(["200", "404"]))

    def test_pod_waiting_failure(self):
        running = {
            "metadata": {"name": "api-old"},
            "status": {
                "containerStatuses": [
                    {"name": "api", "image": "x", "state": {"running": {"startedAt": "now"}}}
                ]
            },
        }
        self.assertIsNone(pod_waiting_failure(running))
        failed = {
            "metadata": {"name": "api-new"},
            "status": {
                "containerStatuses": [
                    {
                        "name": "api",
                        "image": "ghcr.io/podverse/metaboost/api:0.1.16-staging.9",
                        "state": {
                            "waiting": {
                                "reason": "ImagePullBackOff",
                                "message": "403 Forbidden",
                            }
                        },
                    }
                ]
            },
        }
        failure = pod_waiting_failure(failed)
        self.assertEqual(failure["pod"], "api-new")
        self.assertEqual(failure["reason"], "ImagePullBackOff")
        text = format_pod_waiting_failure("metaboost-alpha", failure)
        self.assertIn("api-new", text)
        self.assertIn("imagePullSecret", text)
        self.assertIn("403 Forbidden", text)


if __name__ == "__main__":
    unittest.main()
