"""Synthetic labelled transaction data for training and testing.

Real customer data is never committed to the repository. In production, training
data comes from the BigQuery mart ``analytics.fct_categorised_lines``, where the
customer's own split allocations act as high-quality labels (a feedback loop).
"""

from __future__ import annotations

import random
from dataclasses import dataclass

# Fictional UK-style merchant name parts, per category.
VOCAB: dict[str, dict[str, list[str]]] = {
    "groceries": {
        "brands": ["meadow", "greenfields", "harvest", "corner fresh", "daily basket", "fieldway"],
        "types": ["superstore", "supermarket", "grocer", "market", "food hall", "express", "local"],
    },
    "eating_out": {
        "brands": ["bramble", "copper kettle", "olive tree", "golden wok", "harbour", "fern"],
        "types": ["coffee", "cafe", "restaurant", "kitchen", "takeaway", "pizza", "bistro", "bakery"],
    },
    "transport": {
        "brands": ["northline", "metro", "citylink", "highland", "swift"],
        "types": ["rail", "travel", "buses", "taxis", "parking", "fuel", "petrol", "trains"],
    },
    "bills": {
        "brands": ["brightside", "lumen", "oak iron", "clearwater", "council"],
        "types": ["energy", "mobile", "gym", "water", "broadband", "tax", "insurance"],
    },
    "shopping": {
        "brands": ["castle street", "makers", "trinket", "gadget hub", "paperworks"],
        "types": ["books", "store", "gifts", "electronics", "stationery", "online", "outlet"],
    },
    "clothing": {
        "brands": ["thread loom", "tartan", "stitch", "kilt", "fleece"],
        "types": ["clothing", "fashion", "apparel", "boutique", "shoes", "outfitters", "knitwear"],
    },
    "health": {
        "brands": ["wellspring", "boots lane", "caremore", "riverside"],
        "types": ["pharmacy", "chemist", "dental", "opticians", "clinic", "physio"],
    },
    "entertainment": {
        "brands": ["picture house", "streamly", "arcadia", "lyric"],
        "types": ["cinema", "theatre", "tickets", "games", "streaming", "music"],
    },
    "household": {
        "brands": ["homebase lane", "fixit", "hearth"],
        "types": ["diy", "hardware", "furniture", "homeware", "garden centre"],
    },
    "personal_care": {
        "brands": ["glow", "sheer", "barber", "lotus"],
        "types": ["salon", "barbers", "spa", "beauty", "nails"],
    },
}

# Generic words that appear across many categories, so names are genuinely ambiguous.
SHARED = ["store", "shop", "online", "express", "direct", "centre", "group", "services"]

SUFFIXES = ["", " ltd", " uk", " plc", " 0423", " aberdeen", " edinburgh", " london", " glasgow"]
DESCRIPTIONS = ["CARD PAYMENT", "CONTACTLESS", "QR PAYMENT", "ONLINE", "DIRECT DEBIT", ""]


@dataclass(frozen=True)
class Example:
    merchant: str
    description: str
    category: str
    brand: str = ""

    @property
    def text(self) -> str:
        return f"{self.merchant} {self.description}"


def generate(n: int = 6000, seed: int = 7, label_noise: float = 0.04) -> list[Example]:
    """Generate examples. ``label_noise`` mimics real mislabelled merchant codes."""
    rng = random.Random(seed)
    cats = list(VOCAB)
    out: list[Example] = []
    for _ in range(n):
        cat = rng.choice(cats)
        v = VOCAB[cat]
        # Sometimes drop the brand or the type, so the model must cope with partial names.
        parts = []
        if rng.random() > 0.15:
            parts.append(rng.choice(v["brands"]))
        if rng.random() > 0.1 or not parts:
            parts.append(rng.choice(v["types"]))
        if rng.random() < 0.35:
            parts.append(rng.choice(SHARED))
        merchant = (" ".join(parts) + rng.choice(SUFFIXES)).upper()
        label = rng.choice(cats) if rng.random() < label_noise else cat
        out.append(Example(merchant, rng.choice(DESCRIPTIONS), label, brand=parts[0]))
    return out
