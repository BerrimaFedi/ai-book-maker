import os
import requests
import uuid
import time
from urllib.parse import quote
from dotenv import load_dotenv

load_dotenv()

async def generate_cover_image(topic: str) -> str:
    """
    Generates a cover image for the book using Pollinations.ai (FREE).
    Returns the local path to the saved image.
    """
    try:
        # Better prompt for Pollinations
        clean_topic = topic[:100] # Limit length
        prompt = quote(f"cinematic book cover, title '{clean_topic}', professional design, high resolution, 8k")
        
        # Use a random seed to avoid cached error results
        seed = int(time.time())
        # Use image.pollinations.ai which is more direct
        image_url = f"https://image.pollinations.ai/prompt/{prompt}?width=1024&height=1024&nologo=true&seed={seed}"
        
        print(f"Downloading cover from: {image_url}")
        
        # Add User-Agent to avoid being blocked or getting HTML
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
        }
        
        response = requests.get(image_url, headers=headers, timeout=45)
        
        if response.status_code == 200:
            img_data = response.content
            # Ensure it's not a tiny file (error page masquerading as 200)
            if len(img_data) < 10000: 
                print(f"Downloaded content too small ({len(img_data)} bytes). Possible error.")
                return None

            os.makedirs("covers", exist_ok=True)
            filename = f"covers/{uuid.uuid4()}.png"
            
            with open(filename, 'wb') as handler:
                handler.write(img_data)
                
            print(f"Cover saved successfully: {filename}")
            return filename
        else:
            print(f"Pollinations HTTP error: {response.status_code}")
            return None

    except Exception as e:
        print(f"Exception during cover generation: {e}")
        return None
