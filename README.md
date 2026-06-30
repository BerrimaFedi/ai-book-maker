# AI Book Maker

A full-stack web application that generates complete non-fiction books using AI. Provide a topic, and the app produces a creative title, a 15-chapter outline, full chapter content, and a cover image — all powered by Groq's LLaMA models.

## Features

- Generate a structured 15-chapter book from any topic
- AI-written chapter content (~800–1200 words each, Markdown formatted)
- AI-generated cover image per book
- Export books to PDF
- Persistent storage with SQLite
- Clean reading UI with chapter navigation

## Tech Stack

**Backend**
- Python, FastAPI, SQLAlchemy, SQLite
- Groq API (LLaMA 3.3 70B / LLaMA 3.1 8B fallback)

**Frontend**
- React 19, Vite, Tailwind CSS

## Getting Started

### Prerequisites

- Python 3.10+
- Node.js 18+
- A [Groq API key](https://console.groq.com)

### Backend

```bash
cd backend
pip install -r requirements.txt
```

Create a `.env` file in the `backend/` directory:

```
GROQ_API_KEY=your_groq_api_key_here
```

Start the server:

```bash
uvicorn main:app --reload
```

The API will be available at `http://localhost:8000`.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

The app will be available at `http://localhost:5173`.

## Usage

1. Open the app in your browser
2. Enter a topic (e.g. *"The History of Artificial Intelligence"*)
3. Click **Generate Book** and wait for the AI to write your book
4. Read chapters, view the cover, and export to PDF
