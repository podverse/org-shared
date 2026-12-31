"""Deterministic release-note stitching for Podverse and MetaBoost.

Structured scratchpad fragments live under ``release-notes/scratchpad/<branch>.md``.
The format is intentionally small:

    ---
    order: 20
    audiences: github, web
    category: added
    ---

    ## Short title

    Order: 20
    Audiences: github, web, mobile
    Category: added

    ### GitHub
    - One bullet for GitHub.

    ### Web
    - One bullet for web.

    ### Mobile
    - One bullet for mobile.

The file-level frontmatter supplies defaults. An entry may override
``Order``, ``Audiences``, and ``Category`` before its bullets or audience
sections. Audience sections override the default audiences for that entry;
plain bullets use the default audiences. ``Audiences: none`` marks an
internal-only entry that is consumed without writing a note.

This module never calls an LLM. It merges new bullets after bullets already in
the version note files, enforces audience limits, and deletes consumed
fragments only after every note write succeeds. Free-form/legacy fragments fail
with an actionable message instead of being guessed at.
"""

from __future__ import annotations

import json
import os
import re
import textwrap
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Set, Tuple

SCRATCHPAD_DIR = "release-notes/scratchpad"
SCRATCHPAD_README = SCRATCHPAD_DIR + "/README.md"
LEGACY_SCRATCHPAD = "release-notes/scratchpad.md"
METABOOST_LEGACY_DESCRIPTION = (
    "Unreleased change entries. abcreleasenotes moves them into release notes and removes them."
)

ALL_AUDIENCES = ("github", "web", "mobile")
PRODUCT_AUDIENCES: Dict[str, Tuple[str, ...]] = {
    "podverse": ("github", "web", "mobile"),
    "metaboost": ("github",),
}
CATEGORY_RANK: Dict[str, int] = {
    "added": 10,
    "changed": 20,
    "fixed": 30,
    "security": 40,
    "operator": 50,
    "removed": 60,
}
CATEGORY_HELP = ", ".join(CATEGORY_RANK)
LIMITS: Dict[str, Dict[str, Dict[str, int]]] = {
    "podverse": {
        "github": {"max_bullets": 6},
        "web": {"max_bullets": 6},
        "mobile": {"max_bullets": 4, "max_chars": 500},
    },
    "metaboost": {
        "github": {"max_bullets": 6},
    },
}
NOTE_PATHS: Dict[str, Dict[str, str]] = {
    "podverse": {
        "github": "release-notes/{version}.md",
        "web": "release-notes/web/{version}.md",
        "mobile": "release-notes/mobile/{version}.md",
    },
    "metaboost": {
        "github": "release-notes/{version}.md",
    },
}

FRONTMATTER_RE = re.compile(r"^---\s*$")
H2_RE = re.compile(r"^##(?!#)\s+(.+?)\s*$")
H3_RE = re.compile(r"^###(?!#)\s+(.+?)\s*$")
METADATA_RE = re.compile(r"^(order|audiences|category)\s*:\s*(.+?)\s*$", re.IGNORECASE)
BULLET_RE = re.compile(r"^-\s+(.*)$")
FORMAL_VERSION_RE = re.compile(r"^\d+\.\d+\.\d+$")


class ReleaseNotesError(RuntimeError):
    """Raised when structured notes cannot be stitched safely."""


@dataclass
class FragmentEntry:
    source: str
    index: int
    order: int
    category: str
    bullets: Dict[str, List[str]]
    internal_only: bool
    title: str = ""

    @property
    def audiences(self) -> Tuple[str, ...]:
        return tuple(sorted(self.bullets))

    def summary(self) -> Dict[str, object]:
        return {
            "source": self.source,
            "index": self.index,
            "title": self.title,
            "order": self.order,
            "category": self.category,
            "audiences": list(self.audiences),
            "internal_only": self.internal_only,
            "bullets": {key: list(value) for key, value in sorted(self.bullets.items())},
        }


@dataclass
class ExistingBullet:
    text: str
    raw: str


@dataclass
class _Defaults:
    order: Optional[int] = None
    audiences: Optional[Set[str]] = None
    category: Optional[str] = None


def production_audiences(product: str) -> Tuple[str, ...]:
    if product not in PRODUCT_AUDIENCES:
        raise ReleaseNotesError("Unknown product for release notes: %s" % product)
    return PRODUCT_AUDIENCES[product]


def normalise_bullet(text: str) -> str:
    return " ".join(text.split())


def _parse_audiences(
    value: str, product: str, source: str, line_no: Optional[int] = None
) -> Set[str]:
    raw = value.strip()
    if raw.startswith("[") and raw.endswith("]"):
        raw = raw[1:-1].strip()
    tokens = [token.strip().strip("'\"").lower() for token in re.split(r"[,\s]+", raw)]
    tokens = [token for token in tokens if token]
    where = _line_prefix(source, line_no)
    if not tokens:
        raise ReleaseNotesError("%s: audiences value is empty." % where)
    if "none" in tokens:
        if tokens != ["none"]:
            raise ReleaseNotesError(
                "%s: 'none' cannot be combined with audience targets." % where
            )
        return set()
    allowed = production_audiences(product)
    result: Set[str] = set()
    for token in tokens:
        if token not in ALL_AUDIENCES:
            raise ReleaseNotesError(
                "%s: unknown audience %r. Use github, web, mobile, or none."
                % (where, token)
            )
        if token not in allowed:
            raise ReleaseNotesError(
                "%s: audience %r is not published by %s (allowed: %s, or none)."
                % (where, token, product, ", ".join(allowed))
            )
        result.add(token)
    return result


def _line_prefix(source: str, line_no: Optional[int]) -> str:
    if line_no is None:
        return source
    return "%s:%d" % (source, line_no)


def _parse_order(value: str, source: str, line_no: Optional[int]) -> int:
    text = value.strip()
    if not re.match(r"^-?\d+$", text):
        raise ReleaseNotesError(
            "%s: order must be an integer, got %r." % (_line_prefix(source, line_no), text)
        )
    return int(text)


def _parse_category(value: str, source: str, line_no: Optional[int]) -> str:
    category = value.strip().lower()
    if category not in CATEGORY_RANK:
        raise ReleaseNotesError(
            "%s: unknown category %r. Use one of: %s."
            % (_line_prefix(source, line_no), value, CATEGORY_HELP)
        )
    return category


def _legacy_error(source: str, product: str) -> ReleaseNotesError:
    return ReleaseNotesError(
        "Legacy/free-form scratchpad fragment %s has no structured YAML frontmatter. "
        "The deterministic stitcher will not invent release notes from free-form text. "
        "Convert it to the structured fragment format (see "
        "docs/ALPHA-DEPLOY.md#release-notes-fragment-format), or use the manual fallback: "
        "run abcreleasenotes for %s, or prepare-notes and ship with "
        "--notes-worktree %s=<path>. No files were changed."
        % (source, product, product)
    )


def _split_frontmatter(text: str, source: str, product: str) -> Tuple[_Defaults, List[Tuple[int, str]]]:
    if text.startswith("\ufeff"):
        text = text[1:]
    lines = text.splitlines()
    start = 0
    while start < len(lines) and not lines[start].strip():
        start += 1
    if start >= len(lines) or lines[start].strip() != "---":
        raise _legacy_error(source, product)
    close = None
    for index in range(start + 1, len(lines)):
        if FRONTMATTER_RE.match(lines[index]):
            close = index
            break
    if close is None:
        raise ReleaseNotesError(
            "%s: structured frontmatter starts with '---' but has no closing '---'. "
            "No files were changed." % source
        )
    defaults = _Defaults()
    for index in range(start + 1, close):
        line_no = index + 1
        stripped = lines[index].strip()
        if not stripped or stripped.startswith("#"):
            continue
        if ":" not in stripped:
            raise ReleaseNotesError(
                "%s: frontmatter line must be 'key: value'; got %r."
                % (_line_prefix(source, line_no), stripped)
            )
        key, value = stripped.split(":", 1)
        key = key.strip().lower()
        value = value.strip()
        if not value:
            raise ReleaseNotesError(
                "%s: frontmatter %s has no value." % (_line_prefix(source, line_no), key)
            )
        if key == "order":
            defaults.order = _parse_order(value, source, line_no)
        elif key == "audiences":
            defaults.audiences = _parse_audiences(value, product, source, line_no)
        elif key == "category":
            defaults.category = _parse_category(value, source, line_no)
        else:
            raise ReleaseNotesError(
                "%s: unknown frontmatter key %r. Allowed keys: order, audiences, category."
                % (_line_prefix(source, line_no), key)
            )
    body = [(index + 1, lines[index]) for index in range(close + 1, len(lines))]
    return defaults, body


def parse_fragment_text(text: str, product: str, source: str = "<fragment>") -> List[FragmentEntry]:
    production_audiences(product)
    defaults, body = _split_frontmatter(text, source, product)

    raw_entries: List[Dict[str, object]] = []
    current: Optional[Dict[str, object]] = None
    for line_no, line in body:
        heading = H2_RE.match(line)
        if heading:
            if current is not None:
                raw_entries.append(current)
            current = {
                "title": heading.group(1).strip(),
                "line": line_no,
                "lines": [],
            }
            continue
        if current is None:
            if not line.strip():
                continue
            current = {"title": "", "line": line_no, "lines": []}
        current["lines"].append((line_no, line))
    if current is not None:
        raw_entries.append(current)

    entries: List[FragmentEntry] = []
    for entry_index, raw_entry in enumerate(raw_entries):
        entry = _parse_entry(
            raw_entry,
            defaults,
            product,
            source,
            entry_index,
        )
        if entry is not None:
            entries.append(entry)
    if not entries:
        raise ReleaseNotesError(
            "%s: structured fragment has no entries or bullets. Add a bullet under an audience "
            "target or remove the empty fragment file. No files were changed." % source
        )
    return entries


def _parse_entry(
    raw_entry: Dict[str, object],
    defaults: _Defaults,
    product: str,
    source: str,
    entry_index: int,
) -> Optional[FragmentEntry]:
    title = str(raw_entry.get("title") or "")
    entry_lines: List[Tuple[int, str]] = raw_entry["lines"]  # type: ignore[assignment]
    order = defaults.order if defaults.order is not None else 100
    category = defaults.category if defaults.category is not None else "changed"
    audiences: Optional[Set[str]] = (
        set(defaults.audiences) if defaults.audiences is not None else None
    )
    metadata_phase = True
    current_audience: Optional[str] = None
    section_bullets: Dict[str, List[str]] = {}
    plain_bullets: List[str] = []
    section_seen = False
    current_bullet: List[Optional[Tuple[List[str], int]]] = [None]

    def add_bullet(target: List[str], text: str, line_no: int) -> None:
        cleaned = normalise_bullet(text)
        if not cleaned:
            raise ReleaseNotesError(
                "%s: bullet has no text." % _line_prefix(source, line_no)
            )
        target.append(cleaned)
        current_bullet[0] = (target, len(target) - 1)

    for line_no, raw_line in entry_lines:
        if not raw_line.strip():
            continue
        stripped = raw_line.strip()

        section = H3_RE.match(raw_line)
        if section:
            name = section.group(1).strip().lower()
            if name not in ALL_AUDIENCES:
                raise ReleaseNotesError(
                    "%s: unknown audience section '### %s'. Use ### GitHub, ### Web, or ### Mobile."
                    % (_line_prefix(source, line_no), section.group(1).strip())
                )
            allowed = production_audiences(product)
            if name not in allowed:
                raise ReleaseNotesError(
                    "%s: audience section '### %s' is not valid for %s (allowed: %s)."
                    % (
                        _line_prefix(source, line_no),
                        section.group(1).strip(),
                        product,
                        ", ".join(allowed),
                    )
                )
            section_seen = True
            current_audience = name
            section_bullets.setdefault(name, [])
            metadata_phase = False
            current_bullet[0] = None
            continue

        if raw_line.startswith("#"):
            raise ReleaseNotesError(
                "%s: unsupported heading %r. Entries use '## Title'; audience sections use "
                "'### GitHub', '### Web', or '### Mobile'."
                % (_line_prefix(source, line_no), stripped)
            )

        if metadata_phase:
            meta = METADATA_RE.match(stripped)
            if meta:
                key = meta.group(1).lower()
                value = meta.group(2)
                if key == "order":
                    order = _parse_order(value, source, line_no)
                elif key == "audiences":
                    audiences = _parse_audiences(value, product, source, line_no)
                elif key == "category":
                    category = _parse_category(value, source, line_no)
                continue
            metadata_phase = False

        bullet = BULLET_RE.match(raw_line)
        if bullet:
            text = bullet.group(1)
            if current_audience is not None:
                add_bullet(section_bullets[current_audience], text, line_no)
            else:
                add_bullet(plain_bullets, text, line_no)
            continue

        if raw_line[:1] in (" ", "\t") and current_bullet[0] is not None:
            target, index = current_bullet[0]
            target[index] = normalise_bullet(target[index] + " " + stripped)
            continue

        raise ReleaseNotesError(
            "%s: unrecognized structured fragment line %r. Bullets must start with '- '; "
            "metadata lines are Order: N, Audiences: ... and Category: ...; audience sections "
            "are ### GitHub, ### Web, or ### Mobile. No files were changed."
            % (_line_prefix(source, line_no), stripped)
        )

    bullets_by_audience: Dict[str, List[str]] = {}
    if section_seen:
        for audience, bullets in section_bullets.items():
            if not bullets:
                raise ReleaseNotesError(
                    "%s%s: audience section '### %s' has no bullets."
                    % (
                        _line_prefix(source, None),
                        (" entry %d" % (entry_index + 1)) if title else "",
                        audience.capitalize(),
                    )
                )
            bullets_by_audience[audience] = list(bullets)
        if plain_bullets:
            if audiences is None or not audiences:
                raise ReleaseNotesError(
                    "%s: plain bullets outside audience sections need an "
                    "Audiences: github, web, ... target (not none). No files were changed." % source
                )
            for audience in production_audiences(product):
                if audience in audiences:
                    bullets_by_audience.setdefault(audience, []).extend(plain_bullets)
        return FragmentEntry(
            source=source,
            index=entry_index,
            order=order,
            category=category,
            bullets=bullets_by_audience,
            internal_only=False,
            title=title,
        )

    if audiences is None:
        raise ReleaseNotesError(
            "%s%s: entry has no audience target. Add 'Audiences: github, web, mobile' (or "
            "'Audiences: none' for internal-only), or use ### GitHub / ### Web / ### Mobile "
            "sections. No files were changed."
            % (source, (" entry %d" % (entry_index + 1)) if title else "")
        )
    if not audiences:
        return FragmentEntry(
            source=source,
            index=entry_index,
            order=order,
            category=category,
            bullets={},
            internal_only=True,
            title=title,
        )
    if not plain_bullets:
        raise ReleaseNotesError(
            "%s%s: entry targets %s but has no bullets. No files were changed."
            % (
                source,
                (" entry %d" % (entry_index + 1)) if title else "",
                ", ".join(sorted(audiences)),
            )
        )
    for audience in production_audiences(product):
        if audience in audiences:
            bullets_by_audience[audience] = list(plain_bullets)
    return FragmentEntry(
        source=source,
        index=entry_index,
        order=order,
        category=category,
        bullets=bullets_by_audience,
        internal_only=False,
        title=title,
    )


def classify_fragment_text(text: str, product: str) -> str:
    """Return structured, legacy, or invalid for preflight reporting."""
    if not text or not text.strip():
        return "legacy"
    starts = text.lstrip("\ufeff").lstrip()
    if not starts.startswith("---"):
        return "legacy"
    try:
        parse_fragment_text(text, product, source="<preflight>")
    except ReleaseNotesError:
        return "invalid"
    return "structured"


def legacy_scratchpad_text_has_entries(text: Optional[str], product: str) -> bool:
    if not text or not text.strip():
        return False
    if product == "metaboost":
        lines = [line.strip() for line in text.splitlines() if line.strip()]
        if all(line == METABOOST_LEGACY_DESCRIPTION for line in lines):
            return False
    return True


def scratchpad_fragment_paths(root: Path) -> List[Path]:
    scratch = root / SCRATCHPAD_DIR
    if not scratch.is_dir():
        return []
    paths = []
    for path in scratch.rglob("*"):
        if not path.is_file():
            continue
        rel = path.relative_to(root).as_posix()
        if rel == SCRATCHPAD_README:
            continue
        paths.append(path)
    return sorted(paths, key=lambda item: item.relative_to(root).as_posix())


def formal_version(root: Path) -> str:
    package = root / "package.json"
    try:
        data = json.loads(package.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise ReleaseNotesError("Cannot read %s to find the release version." % package)
    raw = str(data.get("version", ""))
    version = raw.split("-", 1)[0]
    if not FORMAL_VERSION_RE.match(version):
        raise ReleaseNotesError(
            "root package.json version %r is not X.Y.Z or X.Y.Z-suffix." % raw
        )
    return version


def parse_existing_notes(text: str, source: str) -> List[ExistingBullet]:
    if not text or not text.strip():
        return []
    bullets: List[ExistingBullet] = []
    raw_lines: List[str] = []
    text_parts: List[str] = []

    def flush() -> None:
        if not raw_lines:
            return
        combined = normalise_bullet(" ".join(text_parts))
        bullets.append(ExistingBullet(text=combined, raw="\n".join(raw_lines)))
        raw_lines.clear()
        text_parts.clear()

    for line_no, raw_line in enumerate(text.splitlines(), 1):
        if not raw_line.strip():
            flush()
            continue
        if raw_line.startswith("- "):
            flush()
            raw_lines.append(raw_line.rstrip())
            text_parts.append(raw_line[2:].strip())
            continue
        if raw_line[:1] in (" ", "\t") and raw_lines:
            raw_lines.append(raw_line.rstrip())
            text_parts.append(raw_line.strip())
            continue
        raise ReleaseNotesError(
            "Existing notes file %s has unexpected content on line %d: expected Markdown "
            "bullets starting with '- '. Fix the file or use manual --notes-worktree. "
            "No files were changed." % (source, line_no)
        )
    flush()
    return bullets


def _render_bullet(text: str) -> str:
    return "\n".join(
        textwrap.wrap(
            normalise_bullet(text),
            width=88,
            initial_indent="- ",
            subsequent_indent="  ",
            break_long_words=False,
            break_on_hyphens=False,
        )
    )


def _render_notes(existing: Sequence[ExistingBullet], new_bullets: Sequence[str]) -> str:
    parts = [bullet.raw for bullet in existing] + [_render_bullet(text) for text in new_bullets]
    if not parts:
        return ""
    return "\n".join(parts) + "\n"


def _atomic_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + ".alpha-deploy-tmp")
    temp.write_text(text, encoding="utf-8")
    os.replace(temp, path)


def stitch_release_notes(
    root: Path, product: str, dry_run: bool = False
) -> Dict[str, object]:
    """Stitch structured scratchpad fragments into the version note files."""
    root = Path(root)
    audiences = production_audiences(product)
    version = formal_version(root)

    scratchpad = root / LEGACY_SCRATCHPAD
    legacy_text = None
    if scratchpad.is_file():
        legacy_text = scratchpad.read_text(encoding="utf-8")
    if legacy_scratchpad_text_has_entries(legacy_text, product):
        raise ReleaseNotesError(
            "Legacy/free-form scratchpad file %s still has entries. The deterministic stitcher "
            "will not invent notes from it. Convert entries to structured scratchpad fragments "
            "(see docs/ALPHA-DEPLOY.md#release-notes-fragment-format), or run abcreleasenotes "
            "for %s manually, then delete %s. No files were changed."
            % (LEGACY_SCRATCHPAD, product, LEGACY_SCRATCHPAD)
        )

    fragment_paths = scratchpad_fragment_paths(root)
    entries: List[FragmentEntry] = []
    parsed_sources: List[str] = []
    for path in fragment_paths:
        rel = path.relative_to(root).as_posix()
        text = path.read_text(encoding="utf-8")
        if not text.strip():
            raise ReleaseNotesError(
                "Scratchpad fragment %s is empty. Remove it or add a structured entry. "
                "No files were changed." % rel
            )
        parsed = parse_fragment_text(text, product, source=rel)
        entries.extend(parsed)
        parsed_sources.append(rel)

    if not fragment_paths:
        return {
            "product": product,
            "version": version,
            "status": "nothing-to-stitch",
            "dry_run": dry_run,
            "files_written": [],
            "fragments_deleted": [],
            "planned_files": [],
            "planned_fragments": [],
            "entries": [],
            "duplicates_skipped": [],
        }

    ordered_entries = sorted(
        entries,
        key=lambda entry: (
            entry.order,
            CATEGORY_RANK[entry.category],
            entry.source,
            entry.index,
        ),
    )

    notes_paths = {
        audience: root / NOTE_PATHS[product][audience].format(version=version)
        for audience in audiences
    }
    existing_by_audience: Dict[str, List[ExistingBullet]] = {}
    original_text: Dict[str, Optional[str]] = {}
    planned_text: Dict[str, str] = {}
    planned_new: Dict[str, List[str]] = {}
    duplicates: List[Dict[str, str]] = []

    for audience in audiences:
        path = notes_paths[audience]
        original = path.read_text(encoding="utf-8") if path.is_file() else None
        original_text[audience] = original
        existing = parse_existing_notes(
            original or "", path.relative_to(root).as_posix()
        )
        existing_by_audience[audience] = existing
        seen = {normalise_bullet(bullet.text) for bullet in existing}
        new_bullets: List[str] = []
        for entry in ordered_entries:
            for bullet in entry.bullets.get(audience, []):
                key = normalise_bullet(bullet)
                if key in seen:
                    duplicates.append(
                        {"audience": audience, "bullet": key, "source": entry.source}
                    )
                    continue
                seen.add(key)
                new_bullets.append(bullet)
        planned_new[audience] = new_bullets
        rendered = _render_notes(existing, new_bullets)
        planned_text[audience] = rendered

        rel_notes = path.relative_to(root).as_posix()
        limits = LIMITS[product][audience]
        bullet_count = len(existing) + len(new_bullets)
        max_bullets = limits["max_bullets"]
        if bullet_count > max_bullets:
            raise ReleaseNotesError(
                "Release notes %s for %s would have %d bullets (limit %d: %d existing + %d new). "
                "Edit the existing notes or reduce/reorder the structured fragments. "
                "No files were changed." % (rel_notes, product, bullet_count, max_bullets, len(existing), len(new_bullets))
            )
        max_chars = limits.get("max_chars")
        if max_chars is not None:
            char_count = len(rendered.strip())
            if char_count > max_chars:
                raise ReleaseNotesError(
                    "Release notes %s for %s would be %d characters (limit %d: %d existing "
                    "characters plus new bullets). Edit the existing notes or shorten the "
                    "structured fragments. No files were changed."
                    % (rel_notes, product, char_count, max_chars, len((original or "").strip()))
                )
        if not rendered.strip():
            raise ReleaseNotesError(
                "Required release notes file %s would be missing or empty after stitching. "
                "Add a structured fragment targeting %s, or use manual --notes-worktree / "
                "abcreleasenotes. No files were changed." % (rel_notes, audience)
            )

    writes: List[Tuple[Path, str]] = []
    file_summary: List[Dict[str, object]] = []
    for audience in audiences:
        path = notes_paths[audience]
        rel_notes = path.relative_to(root).as_posix()
        planned = planned_text[audience]
        original = original_text[audience]
        changed = original is None or planned != original
        if changed:
            writes.append((path, planned))
        file_summary.append(
            {
                "audience": audience,
                "path": rel_notes,
                "bullets": len(existing_by_audience[audience]) + len(planned_new[audience]),
                "characters": len(planned.strip()),
                "action": "create" if original is None else ("update" if changed else "unchanged"),
            }
        )

    fragment_rel_paths = [path.relative_to(root).as_posix() for path in fragment_paths]
    result: Dict[str, object] = {
        "product": product,
        "version": version,
        "status": "dry-run" if dry_run else "stitched",
        "dry_run": dry_run,
        "files": file_summary,
        "files_written": [],
        "fragments_deleted": [],
        "planned_files": [path.relative_to(root).as_posix() for path, _ in writes],
        "planned_fragments": fragment_rel_paths,
        "entries": [entry.summary() for entry in ordered_entries],
        "duplicates_skipped": duplicates,
    }

    if dry_run:
        return result

    for path, text in writes:
        _atomic_write(path, text)
    result["files_written"] = [path.relative_to(root).as_posix() for path, _ in writes]
    for path in fragment_paths:
        path.unlink()
    result["fragments_deleted"] = fragment_rel_paths
    return result
