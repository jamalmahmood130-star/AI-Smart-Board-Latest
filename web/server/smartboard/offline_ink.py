"""Offline recognition of pen trajectories using the Windows handwriting language pack."""
import os
from typing import Annotated, Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field, FiniteFloat, model_validator


class InkSample(BaseModel):
    content: Literal["text", "digit"] = "text"
    strokes: list[Annotated[list[tuple[FiniteFloat, FiniteFloat]], Field(min_length=1, max_length=30000)]] = Field(min_length=1, max_length=400)

    @model_validator(mode="after")
    def bounded_selection(self):
        if sum(map(len, self.strokes)) > 50000:
            raise ValueError("Select a shorter passage.")
        if any(abs(v) > 1e8 for stroke in self.strokes for point in stroke for v in point):
            raise ValueError("Coordinates exceed the board range.")
        return self


def read_ink(sample: InkSample) -> str:
    if os.name != "nt":
        raise HTTPException(503, "Offline ink recognition requires a Windows classroom server.")
    import pythoncom
    from win32com.client import VARIANT, dynamic

    left = min(x for stroke in sample.strokes for x, _ in stroke)
    top = min(y for stroke in sample.strokes for _, y in stroke)
    right = max(x for stroke in sample.strokes for x, _ in stroke)
    bottom = max(y for stroke in sample.strokes for _, y in stroke)
    # Tablet coordinates use hundredths of a millimetre. Preserve aspect and pen lifts.
    scale = min(26.46, 100000 / max(right-left, bottom-top, 1))
    pythoncom.CoInitialize()
    try:
        ink = dynamic.Dispatch("msinkaut.InkObject")
        context = dynamic.Dispatch("msinkaut.InkRecognizerContext")
        if sample.content == "digit":
            context.Factoid = "DIGIT"
            context.RecognitionFlags = 2  # IRM_Coerce restricts alternatives to the digit factoid.
        for stroke in sample.strokes:
            packets = []
            for x, y in stroke:
                packets.extend((round((x-left)*scale), round((y-top)*scale)))
            ink.CreateStroke(VARIANT(pythoncom.VT_ARRAY | pythoncom.VT_I4, packets), None)
        context.Strokes = ink.Strokes
        result, status = context.Recognize(0)
        return result.TopString.strip() if status == 0 and result else ""
    except pythoncom.com_error as exc:
        raise HTTPException(503, "Windows could not read the ink. Check that your language has Handwriting installed in Windows Settings.") from exc
    finally:
        pythoncom.CoUninitialize()

