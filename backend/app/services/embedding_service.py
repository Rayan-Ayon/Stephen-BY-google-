import os
import logging
from pathlib import Path
from typing import List
from openai import OpenAI
from dotenv import load_dotenv

_backend_env = Path(__file__).resolve().parent.parent.parent / ".env"
if _backend_env.is_file():
    load_dotenv(_backend_env)
load_dotenv()

logger = logging.getLogger(__name__)

SILICONFLOW_EMBEDDING_MODEL = os.getenv("SILICONFLOW_EMBEDDING_MODEL", "Qwen/Qwen3-Embedding-8B")

_client: OpenAI | None = None

if not os.getenv("SILICONFLOW_API_KEY"):
    logger.warning(
        "SILICONFLOW_API_KEY is not set. SiliconFlow embedding calls will fail until configured."
    )


def _get_client() -> OpenAI:
    global _client
    if _client is None:
        api_key = os.getenv("SILICONFLOW_API_KEY")
        if not api_key:
            raise RuntimeError(
                "SILICONFLOW_API_KEY is not set in environment variables. "
                "Please add SILICONFLOW_API_KEY to your .env file."
            )
        _client = OpenAI(
            api_key=api_key,
            base_url="https://api.siliconflow.com/v1",
        )
    return _client


def get_embedding(text: str) -> List[float]:
    """
    Get embedding vector for a given text using SiliconFlow.
    
    Args:
        text: The text to embed
        
    Returns:
        List of floats representing the embedding vector
        
    Raises:
        Exception: If embedding generation fails
    """
    if not text or not text.strip():
        raise ValueError("Text cannot be empty")
    
    try:
        logger.info(f"Generating embedding with model: {SILICONFLOW_EMBEDDING_MODEL}")
        
        response = _get_client().embeddings.create(
            model=SILICONFLOW_EMBEDDING_MODEL,
            input=text
        )
        
        embedding = response.data[0].embedding
        logger.info(f"Generated embedding with {len(embedding)} dimensions")
        
        return embedding
        
    except Exception as e:
        logger.error(f"Embedding generation failed: {str(e)}")
        raise Exception(f"Failed to generate embedding: {str(e)}")


def get_embeddings_batch(texts: List[str]) -> List[List[float]]:
    """
    Get embedding vectors for multiple texts in batch.
    
    Args:
        texts: List of texts to embed
        
    Returns:
        List of embedding vectors
        
    Raises:
        Exception: If any embedding generation fails
    """
    if not texts:
        return []
    
    valid_texts = [t for t in texts if t and t.strip()]
    if not valid_texts:
        raise ValueError("No valid texts to embed")
    
    try:
        logger.info(f"Generating embeddings for {len(valid_texts)} texts")
        
        response = _get_client().embeddings.create(
            model=SILICONFLOW_EMBEDDING_MODEL,
            input=valid_texts
        )
        
        embeddings = [item.embedding for item in response.data]
        logger.info(f"Generated {len(embeddings)} embeddings")
        
        return embeddings
        
    except Exception as e:
        logger.error(f"Batch embedding generation failed: {str(e)}")
        raise Exception(f"Failed to generate embeddings: {str(e)}")