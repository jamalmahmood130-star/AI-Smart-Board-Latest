"""Run from web/server: python -m tests.evaluate_offline_ink PATH_TO_STYLES."""
from pathlib import Path
import sys

import numpy as np

from smartboard.offline_ink import InkSample, read_ink


def distance(expected, actual):
    row = list(range(len(actual) + 1))
    for i, left in enumerate(expected, 1):
        new = [i]
        for j, right in enumerate(actual, 1):
            new.append(min(row[j] + 1, new[-1] + 1, row[j-1] + (left != right)))
        row = new
    return row[-1]


def evaluate(folder):
    errors = characters = word_errors = words = lines = correct_lines = 0
    for path in sorted(folder.glob("style-*-strokes.npy")):
        expected = np.load(path.with_name(path.name.replace("-strokes", "-chars")), allow_pickle=False).item().decode()
        offsets = np.load(path, allow_pickle=False)
        coords = np.cumsum(offsets[:, :2], axis=0)
        # The published examples use y-up offsets. Map to a 40-pixel board line.
        coords *= 40 / np.ptp(coords[:, 1])
        strokes, stroke = [], []
        for (x, y), end in zip(coords, offsets[:, 2]):
            stroke.append((x, -y))
            if end:
                if len(stroke) > 1 or strokes:
                    strokes.append(stroke)
                stroke = []
        if stroke:
            strokes.append(stroke)
        actual = read_ink(InkSample(strokes=strokes))
        errors += distance(expected, actual)
        characters += len(expected)
        word_errors += distance(expected.split(), actual.split())
        words += len(expected.split())
        lines += 1
        correct_lines += expected == actual
    if not lines:
        raise ValueError("No labelled styles found")
    print(f"{lines} lines, {correct_lines} exact; {errors}/{characters} character edits; "
          f"character accuracy {1-errors/characters:.1%}; {word_errors}/{words} word edits")


if __name__ == "__main__":
    evaluate(Path(sys.argv[1]))
