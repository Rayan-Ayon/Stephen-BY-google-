import asyncio
import json
import logging
import os
import re
import time
from typing import Any
from google import genai
from google.genai import types
from app.core.config import GEMINI_API_KEY, GEMINI_MODEL

logger = logging.getLogger(__name__)

_client: genai.Client | None = None


def get_client() -> genai.Client:
    global _client
    if _client is None:
        api_key = GEMINI_API_KEY or os.environ.get("GOOGLE_API_KEY") or os.environ.get("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY not set in environment")
        _client = genai.Client(api_key=api_key)
    return _client


def _strip_json_fences(raw_text: str) -> str:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*\n?", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\n?```\s*$", "", text)
    return text.strip()


async def generate(
    prompt: str = "",
    contents: Any = None,
    response_mime_type: str | None = None,
    response_schema: Any = None,
    system_instruction: str | None = None,
    timeout_seconds: float = 30.0,
) -> dict:
    start_time = time.time()

    candidates = [
        GEMINI_MODEL or "gemini-3.6-flash",
        "gemini-3.6-flash",
        "gemini-3.8-flash",
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
    ]
    fallback_models = list(dict.fromkeys(m for m in candidates if m))
    last_error = None

    input_contents = contents if contents is not None else prompt

    for model_name in fallback_models:
        try:
            config_kwargs: dict[str, Any] = {
                "response_mime_type": response_mime_type,
                "system_instruction": system_instruction,
            }
            if response_schema is not None:
                config_kwargs["response_schema"] = response_schema
            config = types.GenerateContentConfig(**config_kwargs)

            response = await asyncio.wait_for(
                get_client().aio.models.generate_content(
                    model=model_name,
                    contents=input_contents,
                    config=config,
                ),
                timeout=timeout_seconds,
            )

            duration = time.time() - start_time
            text = response.text or ""

            logger.info(f"Generated content in {duration:.2f}s | model={model_name}")

            parsed_obj = getattr(response, "parsed", None)
            if parsed_obj is not None:
                if hasattr(parsed_obj, "model_dump"):
                    result = parsed_obj.model_dump()
                else:
                    result = parsed_obj
            else:
                try:
                    result = json.loads(_strip_json_fences(text))
                except json.JSONDecodeError:
                    result = text

            return {
                "data": result,
                "model": model_name,
                "duration": duration,
            }

        except Exception as e:
            last_error = e
            logger.warning(f"Model {model_name} failed: {e}. Trying fallback...")
            continue

    duration = time.time() - start_time
    logger.error(f"LLM generation failed for all fallback models after {duration:.2f}s: {last_error}", exc_info=True)
    if last_error:
        raise last_error
    raise RuntimeError("No models succeeded")


async def generate_json(
    prompt: str = "",
    contents: Any = None,
    system_instruction: str | None = None,
    response_schema: Any = None,
    timeout_seconds: float = 35.0,
) -> dict:
    """Generate structured JSON response from Gemini."""
    result = await generate(
        prompt=prompt,
        contents=contents,
        response_mime_type="application/json",
        response_schema=response_schema,
        system_instruction=system_instruction,
        timeout_seconds=timeout_seconds,
    )
    return result