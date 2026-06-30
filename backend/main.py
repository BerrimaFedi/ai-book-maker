import os
import uuid
from typing import List, Optional, Dict

from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import Column, String, Integer, Text, JSON, DateTime, ForeignKey, create_engine
from sqlalchemy.orm import sessionmaker, Session, relationship, declarative_base
import datetime
import uvicorn

from services.generator import generate_book_outline, generate_chapter
from services.cover_service import generate_cover_image
from fastapi.staticfiles import StaticFiles
import logging

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# --- Database Setup ---
DATABASE_URL = "sqlite:///./books.db"
engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

class BookModel(Base):
    __tablename__ = "books"
    id = Column(String, primary_key=True, index=True)
    topic = Column(String) # The original prompt
    title = Column(String) # The AI generated title
    outline = Column(JSON)  # List of chapter titles
    cover_image = Column(String, nullable=True) # Path to cover image
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    chapters = relationship("ChapterModel", back_populates="book", cascade="all, delete-orphan")

class ChapterModel(Base):
    __tablename__ = "chapters"
    id = Column(Integer, primary_key=True, index=True)
    book_id = Column(String, ForeignKey("books.id"))
    chapter_index = Column(Integer)
    title = Column(String)
    content = Column(Text)
    book = relationship("BookModel", back_populates="chapters")

Base.metadata.create_all(bind=engine)

os.makedirs("covers", exist_ok=True)
os.makedirs("exports", exist_ok=True)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# --- API Setup ---
app = FastAPI(title="AI Book Maker")

origins = [
    "http://localhost:5173",
    "http://localhost:3000",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/covers", StaticFiles(directory="covers"), name="covers")

# --- Schemas ---
class OutlineRequest(BaseModel):
    topic: str

class ChapterRequest(BaseModel):
    book_id: str
    chapter_index: int
    chapter_title: str

class BookResponse(BaseModel):
    book_id: str
    topic: str
    title: str
    outline: List[str]

class ChapterResponse(BaseModel):
    chapter_index: int
    title: str
    content: str

# --- Endpoints ---

@app.get("/books", response_model=List[BookResponse])
async def list_books():
    db = SessionLocal()
    books = db.query(BookModel).order_by(BookModel.created_at.desc()).all()
    db.close()
    return [{"book_id": b.id, "topic": b.topic, "title": b.title or b.topic, "outline": b.outline} for b in books]

@app.post("/generate/outline", response_model=BookResponse)
async def create_outline(request: OutlineRequest):
    try:
        title, outline = await generate_book_outline(request.topic)
        book_id = str(uuid.uuid4())
        
        db = SessionLocal()
        db_book = BookModel(id=book_id, topic=request.topic, title=title, outline=outline)
        db.add(db_book)
        db.commit()
        db.close()
        
        return {"book_id": book_id, "topic": request.topic, "title": title, "outline": outline}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/generate/chapter", response_model=ChapterResponse)
async def create_chapter(request: ChapterRequest):
    db = SessionLocal()
    book = db.query(BookModel).filter(BookModel.id == request.book_id).first()
    if not book:
        db.close()
        raise HTTPException(status_code=404, detail="Book not found")
    
    try:
        content = await generate_chapter(
            book.topic, 
            request.chapter_title, 
            request.chapter_index, 
            book.outline
        )
        
        # Save chapter
        db_chapter = ChapterModel(
            book_id=request.book_id,
            chapter_index=request.chapter_index,
            title=request.chapter_title,
            content=content
        )
        db.add(db_chapter)
        db.commit()
        db.close()
        
        return {"chapter_index": request.chapter_index, "title": request.chapter_title, "content": content}
    except Exception as e:
        db.close()
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/books/{book_id}/chapters", response_model=Dict[int, str])
async def get_book_chapters(book_id: str):
    db = SessionLocal()
    chapters = db.query(ChapterModel).filter(ChapterModel.book_id == book_id).all()
    db.close()
    return {c.chapter_index: c.content for c in chapters}

@app.post("/books/{book_id}/generate-cover")
async def create_book_cover(book_id: str):
    db = SessionLocal()
    book = db.query(BookModel).filter(BookModel.id == book_id).first()
    if not book:
        db.close()
        raise HTTPException(status_code=404, detail="Book not found")
    
    try:
        cover_path = await generate_cover_image(book.topic)
        if cover_path:
            book.cover_image = cover_path
            db.commit()
            return {"cover_url": f"http://localhost:8001/{cover_path}"}
        else:
            raise HTTPException(status_code=500, detail="Échec de la génération de l'image par l'IA")
    except HTTPException as he:
        raise he
    except Exception as e:
        logger.error(f"Erreur génération couverture : {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        db.close()

@app.get("/download/{book_id}")
async def download_book(book_id: str):
    db = SessionLocal()
    book = db.query(BookModel).filter(BookModel.id == book_id).first()
    if not book:
        db.close()
        raise HTTPException(status_code=404, detail="Book not found")
    
    # Sort chapters by index
    sorted_chapters = sorted(book.chapters, key=lambda x: x.chapter_index)
    
    full_text = ""
    if book.cover_image:
        # Use absolute URL for the image so it works when downloaded
        full_text += f"![Couverture](http://localhost:8001/{book.cover_image})\n\n"
        
    full_text += f"# {book.topic}\n\n"
    for chap in sorted_chapters:
        full_text += f"\n\n{chap.content}\n"
    
    db.close()
    return {"content": full_text}

from fpdf import FPDF
import re

def clean_markdown(text):
    # More robust markdown removal
    text = re.sub(r'#+\s*(.*)', r'\1', text) # Remove headers
    text = re.sub(r'\*\*(.*?)\*\*', r'\1', text) # Remove bold
    text = re.sub(r'\*(.*?)\*', r'\1', text) # Remove italic
    text = re.sub(r'`(.*?)`', r'\1', text) # Remove code blocks
    return text

class PDFBook(FPDF):
    def header(self):
        if hasattr(self, 'book_title') and self.page_no() > 2: # Don't show header on cover/title page
            self.set_font('helvetica', 'I', 8)
            self.cell(0, 10, self.book_title, 0, 0, 'R')
            self.ln(10)

    def footer(self):
        if self.page_no() > 1: # No footer on cover page
            self.set_y(-15)
            self.set_font('helvetica', 'I', 8)
            self.cell(0, 10, f'Page {self.page_no()}', 0, 0, 'C')

@app.get("/books/{book_id}/pdf")
async def export_pdf(book_id: str):
    db = SessionLocal()
    book = db.query(BookModel).filter(BookModel.id == book_id).first()
    if not book:
        db.close()
        raise HTTPException(status_code=404, detail="Book not found")
    
    try:
        pdf = PDFBook()
        # Use generated title if available, fallback to topic
        display_title = book.title or book.topic
        pdf.book_title = display_title
        pdf.alias_nb_pages()
        pdf.set_auto_page_break(auto=True, margin=20)
        
        # 1. COVER PAGE
        pdf.add_page()
        if book.cover_image and os.path.exists(book.cover_image):
            pdf.image(book.cover_image, x=0, y=0, w=210, h=297)
        else:
            pdf.set_fill_color(31, 41, 55)
            pdf.rect(0, 0, 210, 297, 'F')
            pdf.set_text_color(255, 255, 255)
            pdf.set_font("helvetica", 'B', 40)
            pdf.set_y(100)
            pdf.multi_cell(0, 20, display_title.upper(), align='C')
            pdf.set_font("helvetica", 'I', 16)
            pdf.set_y(260)
            pdf.cell(0, 10, "AI BOOK MAKER", ln=True, align='C')

        # 2. TITLE PAGE
        pdf.add_page()
        pdf.set_text_color(0, 0, 0)
        pdf.set_font("times", 'B', 36)
        pdf.set_y(100)
        pdf.multi_cell(0, 20, display_title, align='C')
        pdf.ln(30)
        pdf.set_font("times", 'I', 18)
        pdf.cell(0, 10, f"Généré par AI Book Maker", ln=True, align='C')
        pdf.cell(0, 10, f"Date: {book.created_at.strftime('%d/%m/%Y')}", ln=True, align='C')
        
        # 3. CONTENT (Track pages for TOC)
        toc_entries = []
        sorted_chapters = sorted(book.chapters, key=lambda x: x.chapter_index)
        
        for chap in sorted_chapters:
            pdf.add_page()
            current_page = pdf.page_no()
            toc_entries.append((chap.title, current_page))
            
            # Chapter Label
            pdf.set_font("times", 'B', 16)
            pdf.set_text_color(100, 100, 100)
            pdf.cell(0, 10, f"CHAPITRE {chap.chapter_index + 1}", ln=True, align='L')
            
            # Chapter Title
            pdf.set_font("times", 'B', 28)
            pdf.set_text_color(0, 0, 0)
            safe_title = chap.title.encode('latin-1', 'replace').decode('latin-1')
            pdf.multi_cell(0, 15, safe_title)
            pdf.ln(15)
            
            # Body Text
            pdf.set_font("times", size=12)
            content = clean_markdown(chap.content)
            safe_content = content.encode('latin-1', 'replace').decode('latin-1')
            pdf.multi_cell(0, 8, safe_content, align='J', border=0)
            
        # 4. TABLE OF CONTENTS (At the END to avoid page overwrite bugs)
        pdf.add_page()
        pdf.set_font("times", 'B', 24)
        pdf.cell(0, 20, "Sommaire", ln=True, align='C')
        pdf.ln(10)
        
        pdf.set_font("times", '', 14)
        for title, page in toc_entries:
            safe_title = title.encode('latin-1', 'replace').decode('latin-1')
            # Truncate if long
            short_title = (safe_title[:60] + '...') if len(safe_title) > 63 else safe_title
            
            # Line with dots
            pdf.set_font("times", '', 14)
            w = pdf.get_string_width(short_title) + 2
            pdf.cell(w, 10, short_title)
            
            # Dots
            pdf.set_font("times", '', 10)
            remaining_w = 175 - w
            dots = "." * int(remaining_w / 1.5)
            pdf.cell(remaining_w, 10, dots, align='R')
            
            # Page Number
            pdf.set_font("times", 'B', 14)
            pdf.cell(15, 10, str(page), ln=True, align='R')
            
        pdf_filename = f"exports/{book_id}.pdf"
        os.makedirs("exports", exist_ok=True)
        pdf.output(pdf_filename)
        
        from fastapi.responses import FileResponse
        return FileResponse(pdf_filename, filename=f"{book.topic}.pdf", media_type='application/pdf')
    except Exception as e:
        logger.exception(f"PDF Export Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        db.close()

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8001, reload=True)
