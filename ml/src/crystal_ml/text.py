"""Tokeniser shared with the TypeScript inference code.

This MUST match ``tokenize()`` in ``packages/core/src/categoriser.ts``. Both sides
run the same fixtures (``packages/core/test/fixtures/tokenize.json``) in their tests.
"""

from __future__ import annotations

import re
from itertools import pairwise

STOPWORDS = frozenset({"ltd", "limited", "plc", "uk", "the", "and", "of", "co", "gb", "www", "com"})
_NON_ALNUM = re.compile(r"[^a-z0-9]+")
_DIGITS = re.compile(r"^\d+$")


def tokenize(text: str) -> list[str]:
    words = [
        w
        for w in _NON_ALNUM.sub(" ", text.lower()).split(" ")
        if len(w) > 1 and not _DIGITS.match(w) and w not in STOPWORDS
    ]
    bigrams = [f"{a}_{b}" for a, b in pairwise(words)]
    return words + bigrams
