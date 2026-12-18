"""Train, evaluate and export the transaction categoriser.

Model: Multinomial Naive Bayes over word unigrams + bigrams of the merchant name and
description. Chosen because it is:
  * accurate on short merchant strings,
  * tiny (exports to a few KB of JSON) and fast,
  * trivially portable to TypeScript for in-function inference (no model server).

The exported JSON is consumed by ``predictCategory()`` in ``@crystal/core``.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.metrics import classification_report, f1_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.naive_bayes import MultinomialNB

from .synthetic import Example
from .text import tokenize

MIN_CONFIDENCE = 0.45


@dataclass
class TrainResult:
    model: MultinomialNB
    vectorizer: CountVectorizer
    macro_f1: float
    report: str


def train(examples: list[Example], seed: int = 0, alpha: float = 0.3) -> TrainResult:
    texts = np.array([e.text for e in examples], dtype=object)
    labels = np.array([e.category for e in examples], dtype=object)
    # Hold out whole brands so the score reflects merchants the model has never seen,
    # which is the real production situation. A random split would leak brand names.
    splitter = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=seed)
    train_idx, test_idx = next(splitter.split(texts, labels, groups=[e.brand for e in examples]))
    x_train, x_test = list(texts[train_idx]), list(texts[test_idx])
    y_train, y_test = list(labels[train_idx]), list(labels[test_idx])
    vectorizer = CountVectorizer(analyzer=tokenize, min_df=2)
    model = MultinomialNB(alpha=alpha)
    model.fit(vectorizer.fit_transform(x_train), y_train)

    predictions = model.predict(vectorizer.transform(x_test))
    return TrainResult(
        model=model,
        vectorizer=vectorizer,
        macro_f1=float(f1_score(y_test, predictions, average="macro")),
        report=classification_report(y_test, predictions, digits=3),
    )


def export(result: TrainResult, path: Path, version: str | None = None) -> dict:
    vocab = {str(k): int(v) for k, v in result.vectorizer.vocabulary_.items()}
    payload = {
        "version": version or f"nb-{datetime.now(UTC).date().isoformat()}",
        "classes": [str(c) for c in result.model.classes_],
        "vocabulary": dict(sorted(vocab.items(), key=lambda kv: kv[1])),
        "classLogPrior": np.round(result.model.class_log_prior_, 5).tolist(),
        "featureLogProb": np.round(result.model.feature_log_prob_, 5).tolist(),
        "minConfidence": MIN_CONFIDENCE,
        "metrics": {"macroF1": round(result.macro_f1, 4)},
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, separators=(",", ":")) + "\n")
    return payload


def predict(payload: dict, merchant: str, description: str = "") -> tuple[str, float]:
    """Reference implementation of the TypeScript inference, used in parity tests."""
    vocab = payload["vocabulary"]
    counts: dict[int, int] = {}
    for token in tokenize(f"{merchant} {description}"):
        if token in vocab:
            counts[vocab[token]] = counts.get(vocab[token], 0) + 1
    scores = np.array(payload["classLogPrior"], dtype=float)
    flp = np.array(payload["featureLogProb"], dtype=float)
    for idx, n in counts.items():
        scores += n * flp[:, idx]
    probs = np.exp(scores - scores.max())
    probs /= probs.sum()
    best = int(probs.argmax())
    if not counts or probs[best] < payload["minConfidence"]:
        return "other", float(0 if not counts else probs[best])
    return payload["classes"][best], float(probs[best])
