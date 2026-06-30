import asyncio
from services.llm import generate_content
import logging
import json

logger = logging.getLogger(__name__)

async def generate_book_outline(topic: str):
    """
    Generates a creative title and a 15-chapter outline for the book.
    """
    system_prompt = (
        "You are a professional book editor. Create a structured 15-chapter outline for a non-fiction book "
        "on the provided topic. Also, generate a creative and catchy title for the book. "
        "Return ONLY a valid JSON object with the following structure: "
        '{"title": "Creative Title", "chapters": ["Chapter 1", "Chapter 2", ...]} '
        "Do not include any markdown formatting like ```json."
    )
    
    response = await asyncio.to_thread(generate_content, topic, system_prompt)
    
    # Clean up response if it contains markdown code blocks
    response = response.strip()
    if response.startswith("```"):
        response = response.split("\n", 1)[1]
    if response.endswith("```"):
        response = response.rsplit("\n", 1)[0]
    
    try:
        data = json.loads(response)
        title = data.get("title", topic)
        chapters = data.get("chapters", [])
        if not isinstance(chapters, list):
            raise ValueError("Chapters is not a list")
        return title, chapters[:15]
    except (json.JSONDecodeError, ValueError, AttributeError):
        logger.error(f"Failed to decode JSON outline: {response}")
        # Fallback: Treat the whole thing as chapters and use topic as title
        chapters = [line.strip("- 1234567890. ") for line in response.splitlines() if line.strip()][:15]
        return topic, chapters

async def generate_chapter(topic: str, chapter_title: str, chapter_index: int, outline: list):
    """
    Generates a single chapter.
    """
    outline_str = "\n".join([f"{i+1}. {c}" for i, c in enumerate(outline)])
    system_prompt = (
        f"You are a professional author writing a book about '{topic}'. "
        f"Here is the outline:\n{outline_str}\n\n"
        f"Write Chapter {chapter_index + 1}: '{chapter_title}'. "
        "Write a comprehensive, engaging chapter (approx 800-1200 words). "
        "Use Markdown formatting (headers, bold, lists). "
        "Do not start with 'Chapter X' as the header, just the title or content."
    )
    
    content = await asyncio.to_thread(generate_content, f"Write Chapter {chapter_index + 1} now.", system_prompt)
    return content
