import asyncio
import logging
import os
from typing import TypeVar

from fastapi import HTTPException, Request
from google import genai
from google.genai import types
from pydantic import BaseModel

log = logging.getLogger(__name__)
Result = TypeVar("Result", bound=BaseModel)


async def structured_response(request: Request, contents, instructions: str, schema: type[Result]) -> Result:
    key = os.getenv("GEMINI_API_KEY")
    model = os.getenv("SMART_BOARD_GEMINI_MODEL")
    if not key or not model:
        raise HTTPException(503, "Gemini is not configured. Ask your administrator to connect the AI service.")

    async def generate():
        async with genai.Client(api_key=key, http_options=types.HttpOptions(timeout=30_000)).aio as client:
            output = await client.models.generate_content(
                model=model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=instructions,
                    response_mime_type="application/json",
                    response_schema=schema,
                    max_output_tokens=2500,
                ),
            )
            if not output.text:
                raise ValueError("Empty provider response")
            return schema.model_validate_json(output.text)

    async def disconnected():
        while not await request.is_disconnected():
            await asyncio.sleep(.3)

    tasks = [asyncio.create_task(generate()), asyncio.create_task(disconnected())]
    try:
        completed, _ = await asyncio.wait(tasks, timeout=35, return_when=asyncio.FIRST_COMPLETED)
        if tasks[0] in completed:
            return tasks[0].result()
        if tasks[1] in completed:
            raise HTTPException(499, "The request was cancelled.")
        raise HTTPException(504, "Gemini took too long. Try again.")
    except HTTPException:
        raise
    except Exception as error:
        # Provider errors may contain credential or request details.
        log.warning("Gemini request failed (%s)", type(error).__name__)
        raise HTTPException(502, "Gemini could not complete this request. Try again in a moment.") from error
    finally:
        for task in tasks:
            if not task.done():
                task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
