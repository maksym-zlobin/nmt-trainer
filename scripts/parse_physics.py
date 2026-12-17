#!/usr/bin/env python3
"""Parse saved zno.osvita.ua physics test HTML files into clean JSON datasets."""

from __future__ import annotations

import glob
import json
import os
import re
import shutil
import sys
import urllib.parse
from pathlib import Path
from typing import Any

from bs4 import BeautifulSoup, NavigableString, Tag

ROOT_DIR = Path(__file__).resolve().parent.parent
SOURCES_DIR = ROOT_DIR / "sources"
DATA_DIR = ROOT_DIR / "data"
ASSETS_IMAGES_DIR = ROOT_DIR / "assets" / "images"

OPTION_LETTERS = ["А", "Б", "В", "Г"]
MATCHING_LEFT_KEYS = ["1", "2", "3", "4"]
MATCHING_RIGHT_LETTERS = ["А", "Б", "В", "Г", "Д"]

TOPICS_CONFIG = [
    {
        "id": "nmt_5",
        "type": "nmt",
        "title": "НМТ 2027: тренувальний тест №5",
        "file": "data/nmt_5.json",
        "img_prefix": "nmt5",
        "html_pattern": "НМТ 2027*№5*.html",
        "max_questions": None,
        "duration_minutes": 20,
    },
    {
        "id": "nmt_6",
        "type": "nmt",
        "title": "НМТ 2027: тренувальний тест №6",
        "file": "data/nmt_6.json",
        "img_prefix": "nmt6",
        "html_pattern": "НМТ 2027*№6*.html",
        "max_questions": None,
        "duration_minutes": 20,
    },
    {
        "id": "nmt_7",
        "type": "nmt",
        "title": "НМТ 2027: тренувальний тест №7",
        "file": "data/nmt_7.json",
        "img_prefix": "nmt7",
        "html_pattern": "НМТ 2027*№7*.html",
        "max_questions": None,
        "duration_minutes": 20,
    },
    {
        "id": "kinematics",
        "type": "topic",
        "title": "Кінематика: основні поняття кінематики",
        "file": "data/kinematics.json",
        "img_prefix": "kin",
        "html_pattern": "Кінематика*.html",
        "max_questions": None,
        "duration_minutes": 20,
    },
    {
        "id": "electrostatics",
        "type": "topic",
        "title": "Основи електростатики",
        "file": "data/electrostatics.json",
        "img_prefix": "elec",
        "html_pattern": "Основи електростатики*.html",
        "max_questions": None,
        "duration_minutes": 20,
    },
    {
        "id": "mkt",
        "type": "topic",
        "title": "Основи молекулярно-кінетичної теорії",
        "file": "data/mkt.json",
        "img_prefix": "mkt",
        "html_pattern": "Основи молекулярно-кінетичної теорії*.html",
        "max_questions": None,
        "duration_minutes": 20,
    },
]

GREEK_MAP = {
    "α": r"\alpha",
    "β": r"\beta",
    "γ": r"\gamma",
    "δ": r"\delta",
    "ε": r"\varepsilon",
    "ζ": r"\zeta",
    "η": r"\eta",
    "θ": r"\theta",
    "κ": r"\kappa",
    "λ": r"\lambda",
    "μ": r"\mu",
    "ν": r"\nu",
    "ξ": r"\xi",
    "π": r"\pi",
    "ρ": r"\rho",
    "σ": r"\sigma",
    "τ": r"\tau",
    "υ": r"\upsilon",
    "φ": r"\varphi",
    "χ": r"\chi",
    "ψ": r"\psi",
    "ω": r"\omega",
    "Γ": r"\Gamma",
    "Δ": r"\Delta",
    "Θ": r"\Theta",
    "Λ": r"\Lambda",
    "Ξ": r"\Xi",
    "Π": r"\Pi",
    "Σ": r"\Sigma",
    "Φ": r"\Phi",
    "Ψ": r"\Psi",
    "Ω": r"\Omega",
}

FUNC_NAMES = {"sin", "cos", "tg", "ctg", "ln", "lg", "log", "lim", "max", "min"}

MO_MAP = {
    "−": "-",
    "–": "-",
    "⋅": r"\cdot",
    "×": r"\times",
    "→": r"\to",
    "∘": r"^\circ",
    "≤": r"\le",
    "≥": r"\ge",
    "≠": r"\neq",
    "≈": r"\approx",
    "±": r"\pm",
    "⊙": r"\odot",
    "\u2061": "",
}


def _wrap_braces(tex: str) -> str:
    """Wrap LaTeX argument in braces unless already single simple token."""
    tex = tex.strip()
    if len(tex) == 1 and tex.isalnum():
        return tex
    return "{" + tex + "}"


def mathml_to_latex(node: Tag | NavigableString) -> str:
    """Convert an assistive MathML subtree into a KaTeX-compatible LaTeX string."""
    if isinstance(node, NavigableString):
        return str(node).strip()

    tag = node.name
    if tag in ("math", "mrow", "mstyle", "mpadded", "semantics"):
        parts = [mathml_to_latex(ch) for ch in node.children]
        return "".join(p for p in parts if p)

    if tag == "mn":
        return node.get_text(strip=True)

    if tag == "mi":
        txt = node.get_text(strip=True)
        if not txt:
            return ""
        if txt in GREEK_MAP:
            return GREEK_MAP[txt]
        if txt in FUNC_NAMES:
            return "\\" + ("tan" if txt == "tg" else txt)
        if node.get("mathvariant") == "normal" or len(txt) > 1:
            return rf"\mathrm{{{txt}}}"
        return txt

    if tag == "mo":
        txt = node.get_text(strip=True)
        if txt in MO_MAP:
            mapped = MO_MAP[txt]
            if mapped in (r"\cdot", r"\times", r"\to", r"\le", r"\ge", r"\neq", r"\approx", r"\pm"):
                return f" {mapped} "
            return mapped
        if txt in ("+", "-", "=", "<", ">"):
            return f" {txt} "
        if txt in (",", ";"):
            return f"{txt} "
        return txt

    if tag == "mtext":
        raw = node.get_text()
        if raw.replace("\xa0", "").strip() == "":
            return r"\ "
        cleaned = raw.replace("\xa0", " ").strip()
        return rf"\text{{{cleaned}}}"

    if tag == "mspace":
        return r"\ "

    if tag == "msup":
        children = [ch for ch in node.children if isinstance(ch, Tag)]
        if len(children) != 2:
            return "".join(mathml_to_latex(ch) for ch in children)
        base = mathml_to_latex(children[0]).strip()
        sup = mathml_to_latex(children[1]).strip()
        if not base:
            return f"{{}}^{_wrap_braces(sup)}"
        return f"{base}^{_wrap_braces(sup)}"

    if tag == "msub":
        children = [ch for ch in node.children if isinstance(ch, Tag)]
        if len(children) != 2:
            return "".join(mathml_to_latex(ch) for ch in children)
        base = mathml_to_latex(children[0]).strip()
        sub = mathml_to_latex(children[1]).strip()
        if not base:
            return f"{{}}_{_wrap_braces(sub)}"
        return f"{base}_{_wrap_braces(sub)}"

    if tag == "msubsup":
        children = [ch for ch in node.children if isinstance(ch, Tag)]
        if len(children) != 3:
            return "".join(mathml_to_latex(ch) for ch in children)
        base = mathml_to_latex(children[0]).strip()
        sub = mathml_to_latex(children[1]).strip()
        sup = mathml_to_latex(children[2]).strip()
        prefix = base if base else "{}"
        return f"{prefix}_{_wrap_braces(sub)}^{_wrap_braces(sup)}"

    if tag == "mfrac":
        children = [ch for ch in node.children if isinstance(ch, Tag)]
        if len(children) != 2:
            return "".join(mathml_to_latex(ch) for ch in children)
        num = mathml_to_latex(children[0]).strip()
        den = mathml_to_latex(children[1]).strip()
        return rf"\frac{{{num}}}{{{den}}}"

    if tag == "msqrt":
        inner = "".join(mathml_to_latex(ch) for ch in node.children).strip()
        return rf"\sqrt{{{inner}}}"

    if tag == "mover":
        children = [ch for ch in node.children if isinstance(ch, Tag)]
        if len(children) == 2:
            base = mathml_to_latex(children[0]).strip()
            over_raw = children[1].get_text(strip=True)
            if over_raw == "→":
                return rf"\vec{{{base}}}"
            over = mathml_to_latex(children[1]).strip()
            return rf"\overset{{{over}}}{{{base}}}"
        return "".join(mathml_to_latex(ch) for ch in children)

    if tag == "mfenced":
        open_ch = node.get("open", "(")
        close_ch = node.get("close", ")")
        inner = ", ".join(mathml_to_latex(ch) for ch in node.children if isinstance(ch, Tag))
        return f"{open_ch}{inner}{close_ch}"

    return "".join(mathml_to_latex(ch) for ch in node.children)


def clean_tex(tex: str) -> str:
    """Normalize whitespace inside a LaTeX expression without altering signs/numbers."""
    tex = re.sub(r"\s{2,}", " ", tex).strip()
    # Fix decimal comma spacing like "1, 6" -> "1,6"
    tex = re.sub(r"(\d),\s+(\d)", r"\1,\2", tex)
    # Fix leading unary minus spacing like " - 3,2" -> "-3,2" when at start or after "=" / "("
    tex = re.sub(r"^\s*-\s+", "-", tex)
    tex = re.sub(r"([=(,;])\s+-\s+", r"\1 -", tex)
    tex = re.sub(r"\s+([,.;)])", r"\1", tex)
    tex = re.sub(r"(\()\s+", r"\1", tex)
    return tex


def extract_node_text(root: Tag) -> str:
    """Extract clean text from an HTML fragment, converting <latex>, <sup>, <sub> to $...$."""
    tokens: list[str] = []

    def walk(el: Tag | NavigableString) -> None:
        if isinstance(el, NavigableString):
            tokens.append(str(el))
            return

        name = el.name
        if name in ("script", "style", "img", "svg"):
            return
        if name == "br":
            tokens.append("\n")
            return
        if name == "latex":
            math_el = el.select_one("mjx-assistive-mml math")
            if math_el is not None:
                tex = clean_tex(mathml_to_latex(math_el))
                if tex:
                    # Keep trailing sentence punctuation outside $...$ when it's just a lone dot/comma at end
                    m_trail = re.match(r"^(.*?)([.,;:])$", tex)
                    if m_trail and m_trail.group(1).strip():
                        tokens.append(f"${m_trail.group(1).strip()}${m_trail.group(2)}")
                    else:
                        tokens.append(f"${tex}$")
                return
            # Fallback if no assistive-mml
            txt = el.get_text(" ", strip=True)
            if txt:
                tokens.append(txt)
            return
        if name == "mjx-container":
            # Only reached if outside <latex>
            math_el = el.select_one("mjx-assistive-mml math")
            if math_el is not None:
                tex = clean_tex(mathml_to_latex(math_el))
                if tex:
                    tokens.append(f"${tex}$")
            return
        if name == "sup":
            inner = el.get_text(strip=True)
            if inner:
                tokens.append(f"$^{_wrap_braces(inner)}$")
            return
        if name == "sub":
            inner = el.get_text(strip=True)
            if inner:
                tokens.append(f"$_{_wrap_braces(inner)}$")
            return

        is_block = name in ("p", "div", "tr")
        if is_block and tokens and not tokens[-1].endswith("\n"):
            tokens.append("\n")
        for ch in el.children:
            walk(ch)
        if is_block:
            tokens.append("\n")

    walk(root)
    text = "".join(tokens)
    text = text.replace("\xa0", " ")

    # Attach empty-base exponents like "м/c${}^{2}$" -> "$\text{м/c}^2$" or "$10$ м/c${}^{2}$" -> "$10\ \text{м/c}^2$"
    text = re.sub(
        r"\$([^$]+)\$\s+([A-Za-zА-Яа-яІіЇїЄєҐґ/]+)\$\{\}\^(\{[^}]+\}|[A-Za-z0-9])\s*\$",
        lambda m: f"${m.group(1)}\\ \\text{{{m.group(2)}}}^{m.group(3)}$",
        text,
    )
    text = re.sub(
        r"([A-Za-zА-Яа-яІіЇїЄєҐґ/]+)\$\{\}\^(\{[^}]+\}|[A-Za-z0-9])\s*\$",
        lambda m: f"$\\text{{{m.group(1)}}}^{m.group(2)}$",
        text,
    )

    # Convert standalone special symbols outside $...$ if any
    def convert_outside_math(s: str) -> str:
        parts = re.split(r"(\$[^$]+\$)", s)
        for i in range(0, len(parts), 2):
            seg = parts[i]
            seg = seg.replace("−", "-")
            seg = re.sub(r"(\d)\s*°", r"$\1^\\circ$", seg)
            parts[i] = seg
        return "".join(parts)

    text = convert_outside_math(text)

    # Clean whitespace per line while preserving paragraph structure
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in text.splitlines()]
    paragraphs: list[str] = []
    for ln in lines:
        if ln:
            paragraphs.append(ln)
    return "\n\n".join(paragraphs).strip()


def copy_task_image(src_attr: str, dest_dir: Path, dest_stem: str) -> str:
    """Copy an image referenced in HTML from sources/ into assets/images/<topic>/."""
    decoded = urllib.parse.unquote(src_attr).lstrip("./")
    src_path = SOURCES_DIR / decoded
    if not src_path.is_file():
        raise FileNotFoundError(f"Referenced image not found: {src_path}")
    ext = src_path.suffix.lower() or ".png"
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_path = dest_dir / f"{dest_stem}{ext}"
    shutil.copy2(src_path, dest_path)
    return str(dest_path.relative_to(ROOT_DIR)).replace("\\", "/")


def _extract_answer_text(ans_div: Tag, fallback_label: str, dest_dir: Path, img_stem: str) -> tuple[str, str | None]:
    """Extract text and optional image from an .answer element after removing its marker."""
    ans_clone = BeautifulSoup(str(ans_div), "lxml").select_one(".answer")
    assert ans_clone is not None
    marker_span = ans_clone.select_one("span.marker")
    label = marker_span.get_text(strip=True) if marker_span else fallback_label
    if marker_span:
        marker_span.decompose()

    opt_img = ans_clone.find("img")
    img_path: str | None = None
    if opt_img and opt_img.get("src"):
        img_path = copy_task_image(opt_img["src"], dest_dir, img_stem)

    opt_text = extract_node_text(ans_clone)
    if not opt_text:
        opt_text = label if opt_img else ""
    return opt_text, img_path


def _parse_single_card(card: Tag, dest_img_dir: Path, q_stem: str) -> dict[str, Any] | None:
    """Parse a 4-option single-choice card (А-Г)."""
    ans_divs = card.select(".answers .answer")
    tbl_headers = [th.get_text(strip=True) for th in card.select("table.select-answers-variants th")]
    if len(ans_divs) != 4 or tbl_headers != OPTION_LETTERS:
        return None

    markers = card.select("table.select-answers-variants td span.marker")
    ok_indices = [idx for idx, sp in enumerate(markers) if "ok" in sp.get("class", [])]
    if len(ok_indices) != 1:
        return None
    correct_idx = ok_indices[0]

    options: list[str] = []
    opt_img_paths: list[str | None] = []
    has_any_opt_img = False
    for i, ans_div in enumerate(ans_divs):
        opt_text, opt_path = _extract_answer_text(
            ans_div, OPTION_LETTERS[i], dest_img_dir, f"{q_stem}_opt{OPTION_LETTERS[i]}"
        )
        if not opt_text:
            return None
        if opt_path:
            has_any_opt_img = True
        options.append(opt_text)
        opt_img_paths.append(opt_path)

    return {
        "taskType": "single",
        "options": options,
        "optionImages": opt_img_paths if has_any_opt_img else None,
        "correctIndex": correct_idx,
    }


def _parse_matching_card(card: Tag, dest_img_dir: Path, q_stem: str) -> dict[str, Any] | None:
    """Parse a 4x5 matching card (1-4 x А-Д)."""
    ans_blocks = card.select(".answers")
    if len(ans_blocks) != 2:
        return None

    left_divs = ans_blocks[0].select(".answer")
    right_divs = ans_blocks[1].select(".answer")
    if len(left_divs) != 4 or len(right_divs) != 5:
        return None

    tbl = card.select_one("table.select-answers-variants")
    if tbl is None:
        return None
    rows = tbl.select("tr")
    if len(rows) != 5:
        return None
    col_headers = [th.get_text(strip=True) for th in rows[0].select("th")]
    if col_headers != ["", *MATCHING_RIGHT_LETTERS]:
        return None

    correct_matches: dict[str, str] = {}
    for row_idx, row in enumerate(rows[1:]):
        row_th = row.select_one("th")
        row_key = row_th.get_text(strip=True) if row_th else MATCHING_LEFT_KEYS[row_idx]
        if row_key != MATCHING_LEFT_KEYS[row_idx]:
            return None
        markers = row.select("td span.marker")
        if len(markers) != 5:
            return None
        ok_cols = [c_idx for c_idx, sp in enumerate(markers) if "ok" in sp.get("class", [])]
        if len(ok_cols) != 1:
            return None
        correct_matches[row_key] = MATCHING_RIGHT_LETTERS[ok_cols[0]]

    left_items: list[str] = []
    for i, div in enumerate(left_divs):
        txt, _ = _extract_answer_text(
            div, MATCHING_LEFT_KEYS[i], dest_img_dir, f"{q_stem}_left{MATCHING_LEFT_KEYS[i]}"
        )
        if not txt:
            return None
        left_items.append(txt)

    right_items: list[str] = []
    for i, div in enumerate(right_divs):
        txt, _ = _extract_answer_text(
            div, MATCHING_RIGHT_LETTERS[i], dest_img_dir, f"{q_stem}_right{MATCHING_RIGHT_LETTERS[i]}"
        )
        if not txt:
            return None
        right_items.append(txt)

    return {
        "taskType": "matching",
        "leftItems": left_items,
        "rightItems": right_items,
        "correctMatches": correct_matches,
    }


def _parse_numeric_card(card: Tag) -> dict[str, Any] | None:
    """Parse a short-answer numeric card."""
    if card.select(".answers .answer"):
        return None

    raw_answer: str | None = None
    for qi in card.select(".q-info"):
        txt = qi.get_text(" ", strip=True)
        m = re.match(r"^Правильна відповідь:\s*(.+)$", txt)
        if m:
            raw_answer = m.group(1).strip()
            break

    if not raw_answer:
        return None

    # Validate single numeric value (allowing decimal dot or comma, optional leading minus)
    normalized = raw_answer.replace(",", ".").replace(" ", "")
    if not re.fullmatch(r"-?\d+(?:\.\d+)?", normalized):
        return None

    return {
        "taskType": "numeric",
        "correctAnswer": raw_answer.replace(" ", ""),
    }


def _get_task_max_score(item: dict[str, Any]) -> int:
    """Return the maximum raw score for a parsed task."""
    task_type = item.get("taskType", "single")
    if task_type == "matching":
        return len(item.get("correctMatches", {})) or 4
    if task_type == "numeric":
        return 2
    return 1


def parse_topic(cfg: dict[str, Any]) -> list[dict[str, Any]]:
    """Parse one HTML file into single, matching, and numeric tasks."""
    matches = sorted(SOURCES_DIR.glob(cfg["html_pattern"]))
    if not matches:
        raise FileNotFoundError(f"No HTML file matching {cfg['html_pattern']} in {SOURCES_DIR}")
    html_path = matches[0]

    with open(html_path, "r", encoding="utf-8") as f:
        soup = BeautifulSoup(f.read(), "lxml")

    dest_img_dir = ASSETS_IMAGES_DIR / cfg["id"]
    if dest_img_dir.exists():
        shutil.rmtree(dest_img_dir)

    max_q = cfg.get("max_questions")
    questions: list[dict[str, Any]] = []
    for card in soup.select(".task-card"):
        if max_q is not None and len(questions) >= max_q:
            break

        q_div = card.select_one(".question")
        exp_div = card.select_one(".explanation")
        if q_div is None or exp_div is None:
            continue

        # Remove leading "Пояснення" heading before extracting text
        exp_clone = BeautifulSoup(str(exp_div), "lxml").select_one(".explanation")
        assert exp_clone is not None
        first_strong = exp_clone.find("strong")
        if first_strong and first_strong.get_text(strip=True) == "Пояснення":
            first_strong.decompose()

        exp_imgs = exp_clone.find_all("img")
        if len(exp_imgs) > 1:
            # Skip multi-image table explanations to keep explanationImage single-valued
            continue

        q_text = extract_node_text(q_div)
        exp_text = extract_node_text(exp_clone)
        if not q_text or not exp_text:
            continue

        q_num = len(questions) + 1
        q_stem = f"{cfg['img_prefix']}_q{q_num:02d}"

        payload = (
            _parse_single_card(card, dest_img_dir, q_stem)
            or _parse_matching_card(card, dest_img_dir, q_stem)
            or _parse_numeric_card(card)
        )
        if payload is None:
            continue

        q_img_tags = q_div.find_all("img")
        q_image: str | None = None
        if q_img_tags:
            q_image = copy_task_image(q_img_tags[0]["src"], dest_img_dir, q_stem)

        exp_image: str | None = None
        if len(exp_imgs) == 1 and exp_imgs[0].get("src"):
            exp_image = copy_task_image(exp_imgs[0]["src"], dest_img_dir, f"{q_stem}_exp")

        counter_el = card.select_one(".counter")
        counter_txt = counter_el.get_text(strip=True) if counter_el else f"Завдання {q_num}"

        questions.append(
            {
                "id": q_num,
                **payload,
                "question": q_text,
                "image": q_image,
                "explanation": exp_text,
                "explanationImage": exp_image,
                "source": f"zno.osvita.ua — Фізика ({cfg['title']}, {counter_txt})",
            }
        )

    out_path = ROOT_DIR / cfg["file"]
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(questions, f, ensure_ascii=False, indent=2)
        f.write("\n")

    return questions


def parse_scale_table(scale_path: Path) -> list[tuple[int, int]]:
    """Parse raw->NMT-200 pairs from sources/scale_physics.txt."""
    text = scale_path.read_text(encoding="utf-8").strip()
    if not text:
        return []
    pairs: list[tuple[int, int]] = []
    single_nums: list[int] = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if re.fullmatch(r"\d+", stripped):
            single_nums.append(int(stripped))
        else:
            nums = re.findall(r"\d+", stripped)
            # Only accept two-number lines that are not range headers like "100–200"
            if len(nums) == 2 and "–" not in stripped and "-" not in stripped:
                pairs.append((int(nums[0]), int(nums[1])))
    if not pairs and len(single_nums) >= 2:
        for i in range(0, len(single_nums) - 1, 2):
            pairs.append((single_nums[i], single_nums[i + 1]))
    return pairs


def build_topics_index(topic_stats: dict[str, tuple[int, int]]) -> bool:
    """Build data/topics.json if sources/scale_physics.txt is populated."""
    scale_path = SOURCES_DIR / "scale_physics.txt"
    pairs = parse_scale_table(scale_path)
    if not pairs:
        print("INFO: sources/scale_physics.txt is empty; skipping data/topics.json.")
        return False

    official_max = max(raw for raw, _ in pairs)
    scale_map = dict(pairs)
    passing_raws = [raw for raw, nmt in pairs if nmt >= 100]
    official_pass = min(passing_raws) if passing_raws else 0

    topics_out = []
    for cfg in TOPICS_CONFIG:
        q_count, max_raw_score = topic_stats[cfg["id"]]
        if cfg["type"] == "nmt":
            if max_raw_score == official_max:
                pass_threshold = official_pass
                adapted_scale = {
                    str(score): scale_map.get(score, 0) for score in range(official_max + 1)
                }
            else:
                pass_threshold = (
                    max(1, round(official_pass * max_raw_score / official_max))
                    if official_max
                    else 0
                )
                adapted_scale = {}
                for score in range(max_raw_score + 1):
                    mapped_raw = round(score * official_max / max_raw_score) if max_raw_score else 0
                    adapted_scale[str(score)] = scale_map.get(mapped_raw, 0)
        else:
            pass_threshold = None
            adapted_scale = None

        topics_out.append(
            {
                "id": cfg["id"],
                "type": cfg["type"],
                "title": cfg["title"],
                "file": cfg["file"],
                "questionCount": q_count,
                "maxRawScore": max_raw_score,
                "durationMinutes": cfg.get("duration_minutes", 20),
                "passThreshold": pass_threshold,
                "scaleTable": adapted_scale,
            }
        )

    topics_path = DATA_DIR / "topics.json"
    with open(topics_path, "w", encoding="utf-8") as f:
        json.dump(topics_out, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return True


def validate_outputs(topic_stats: dict[str, tuple[int, int]]) -> None:
    """Verify all JSON files, image paths, taskType schemas, and text fields."""
    errors: list[str] = []
    for cfg in TOPICS_CONFIG:
        json_path = ROOT_DIR / cfg["file"]
        with open(json_path, "r", encoding="utf-8") as f:
            items = json.load(f)

        if cfg["type"] == "topic" and len(items) < 15:
            errors.append(f"{cfg['file']}: expected at least 15 questions, got {len(items)}")
        elif cfg["type"] == "nmt":
            if len(items) != 20:
                errors.append(f"{cfg['file']}: expected 20 questions, got {len(items)}")
            total_raw = sum(_get_task_max_score(it) for it in items)
            if total_raw != 32:
                errors.append(f"{cfg['file']}: expected maxRawScore=32, got {total_raw}")

        for item in items:
            qid = item.get("id")
            task_type = item.get("taskType")
            if task_type not in ("single", "matching", "numeric"):
                errors.append(f"{cfg['file']} id={qid}: invalid taskType={task_type}")
                continue
            if not isinstance(item.get("question"), str) or not item["question"].strip():
                errors.append(f"{cfg['file']} id={qid}: empty question")
            if not isinstance(item.get("explanation"), str) or not item["explanation"].strip():
                errors.append(f"{cfg['file']} id={qid}: empty explanation")

            if task_type == "single":
                opts = item.get("options")
                if (
                    not isinstance(opts, list)
                    or len(opts) != 4
                    or any(not isinstance(o, str) or not o.strip() for o in opts)
                ):
                    errors.append(f"{cfg['file']} id={qid}: invalid options")
                ci = item.get("correctIndex")
                if not isinstance(ci, int) or not (0 <= ci <= 3):
                    errors.append(f"{cfg['file']} id={qid}: invalid correctIndex={ci}")
                opt_imgs = item.get("optionImages")
                if opt_imgs is not None:
                    if not isinstance(opt_imgs, list) or len(opt_imgs) != 4:
                        errors.append(f"{cfg['file']} id={qid}: invalid optionImages length")
                    else:
                        for p in opt_imgs:
                            if p is not None and not (ROOT_DIR / p).is_file():
                                errors.append(f"{cfg['file']} id={qid}: missing optionImage file {p}")
            elif task_type == "matching":
                left = item.get("leftItems")
                right = item.get("rightItems")
                matches = item.get("correctMatches")
                if (
                    not isinstance(left, list)
                    or len(left) != 4
                    or any(not isinstance(x, str) or not x.strip() for x in left)
                ):
                    errors.append(f"{cfg['file']} id={qid}: invalid leftItems")
                if (
                    not isinstance(right, list)
                    or len(right) != 5
                    or any(not isinstance(x, str) or not x.strip() for x in right)
                ):
                    errors.append(f"{cfg['file']} id={qid}: invalid rightItems")
                if (
                    not isinstance(matches, dict)
                    or set(matches.keys()) != set(MATCHING_LEFT_KEYS)
                    or any(v not in MATCHING_RIGHT_LETTERS for v in matches.values())
                ):
                    errors.append(f"{cfg['file']} id={qid}: invalid correctMatches={matches}")
            elif task_type == "numeric":
                ans = item.get("correctAnswer")
                if not isinstance(ans, str) or not ans.strip():
                    errors.append(f"{cfg['file']} id={qid}: invalid correctAnswer={ans}")
                else:
                    try:
                        float(ans.replace(",", "."))
                    except ValueError:
                        errors.append(f"{cfg['file']} id={qid}: non-numeric correctAnswer={ans}")

            for field in ("image", "explanationImage"):
                val = item.get(field)
                if val is not None and not (ROOT_DIR / val).is_file():
                    errors.append(f"{cfg['file']} id={qid}: missing {field} file {val}")

    if errors:
        for e in errors:
            print("VALIDATION ERROR:", e, file=sys.stderr)
        sys.exit(1)

    print("Validation passed for all topics:", topic_stats)


def main() -> None:
    topic_stats: dict[str, tuple[int, int]] = {}
    total_images = 0

    for cfg in TOPICS_CONFIG:
        items = parse_topic(cfg)
        max_raw = sum(_get_task_max_score(it) for it in items)
        topic_stats[cfg["id"]] = (len(items), max_raw)

        img_dir = ASSETS_IMAGES_DIR / cfg["id"]
        img_count = len(list(img_dir.glob("*"))) if img_dir.exists() else 0
        total_images += img_count
        print(
            f"{cfg['id']}: {len(items)} questions (maxRawScore={max_raw}) -> {cfg['file']} ({img_count} images copied)"
        )

    build_topics_index(topic_stats)
    validate_outputs(topic_stats)
    print(f"Total images copied: {total_images}")


if __name__ == "__main__":
    main()
