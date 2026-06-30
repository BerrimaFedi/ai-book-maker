import os
import logging
from groq import Groq
from dotenv import load_dotenv

load_dotenv()

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

api_key = os.getenv("GROQ_API_KEY")
if not api_key:
    logger.error("GROQ_API_KEY not found in environment variables.")
    raise ValueError("GROQ_API_KEY not found.")

client = Groq(api_key=api_key)

# Model constants
PRIMARY_MODEL = "llama-3.3-70b-versatile"
FALLBACK_MODEL = "llama-3.1-8b-instant"

import time

def generate_content(prompt: str, system_instruction: str = None) -> str:
    """
    Generates content using the Groq API with automatic retries and model fallback.
    """
    # 1. Try with Primary Model (Llama 70b)
    result = _generate_with_retry(prompt, system_instruction, PRIMARY_MODEL, max_retries=3)
    
    if result:
        return result
        
    # 2. Fallback to 8b Model if 70b is hit with rate limits
    logger.warning(f"Falling back to {FALLBACK_MODEL} due to persistent rate limits.")
    return _generate_with_retry(prompt, system_instruction, FALLBACK_MODEL, max_retries=3)

def _generate_with_retry(prompt: str, system_instruction: str, model: str, max_retries: int) -> str:
    base_delay = 5
    
    for attempt in range(max_retries):
        try:
            messages = []
            if system_instruction:
                messages.append({"role": "system", "content": system_instruction})
            
            messages.append({"role": "user", "content": prompt})

            completion = client.chat.completions.create(
                model=model,
                messages=messages,
                temperature=0.7,
                max_tokens=8192,
                top_p=1,
                stream=False,
                stop=None,
            )

            return completion.choices[0].message.content
        except Exception as e:
            error_str = str(e).lower()
            if "429" in error_str or "rate_limit_exceeded" in error_str:
                if attempt < max_retries - 1:
                    delay = base_delay * (2 ** attempt)
                    logger.warning(f"Rate limit for {model}. Retrying in {delay}s...")
                    time.sleep(delay)
                    continue
                else:
                    return None # Signal failure for this model
            
            logger.error(f"Error generating with {model}: {e}")
            raise e
    return None
