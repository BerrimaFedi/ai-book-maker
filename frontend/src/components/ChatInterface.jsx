import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import { BookOpen, Send, Download, Loader2, History, Plus, ChevronRight, Image as ImageIcon, FileText, Volume2, Square } from 'lucide-react';

const API_BASE = 'http://localhost:8001';

export default function ChatInterface() {
    const [topic, setTopic] = useState('');
    const [isGenerating, setIsGenerating] = useState(false);
    const [isGeneratingCover, setIsGeneratingCover] = useState(false);
    const [status, setStatus] = useState('');
    const [progress, setProgress] = useState(0);
    const [book, setBook] = useState(null);
    const [chapters, setChapters] = useState({});
    const [history, setHistory] = useState([]);
    const [showHistory, setShowHistory] = useState(false);
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [speakingChapterIndex, setSpeakingChapterIndex] = useState(null);

    const bottomRef = useRef(null);

    // Fetch book history on load
    useEffect(() => {
        fetchHistory();
    }, []);

    const fetchHistory = async () => {
        try {
            const res = await fetch(`${API_BASE}/books`);
            if (res.ok) {
                const data = await res.json();
                setHistory(data);
            }
        } catch (e) {
            console.error("Failed to fetch history", e);
        }
    };

    const loadBook = async (bookData) => {
        setBook(bookData);
        setChapters({});
        setTopic(bookData.topic);
        try {
            const res = await fetch(`${API_BASE}/books/${bookData.book_id}/chapters`);
            if (res.ok) {
                const data = await res.json();
                setChapters(data);
            }
        } catch (e) {
            console.error("Failed to load chapters", e);
        }
    };

    const startNewBook = () => {
        setBook(null);
        setChapters({});
        setTopic('');
        setProgress(0);
        setStatus('');
    };

    const generateBook = async () => {
        if (!topic.trim()) return;

        setIsGenerating(true);
        setBook(null);
        setChapters({});
        setStatus('Génération de l\'outline...');
        setProgress(5);

        try {
            const outlineRes = await fetch(`${API_BASE}/generate/outline`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ topic }),
            });

            if (!outlineRes.ok) throw new Error('Échec de la génération de l\'outline');

            const outlineData = await outlineRes.json();
            setBook(outlineData);
            setStatus(`Outline généré (${outlineData.outline.length} chapitres). Début de l'écriture...`);
            setProgress(10);

            const totalChapters = outlineData.outline.length;

            for (let i = 0; i < totalChapters; i++) {
                const chapterTitle = outlineData.outline[i];
                setStatus(`Écriture du Chapitre ${i + 1}: ${chapterTitle}...`);

                const chapterRes = await fetch(`${API_BASE}/generate/chapter`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        book_id: outlineData.book_id,
                        chapter_index: i,
                        chapter_title: chapterTitle
                    }),
                });

                if (!chapterRes.ok) {
                    console.error(`Échec chapitre ${i + 1}`);
                    continue;
                }

                const chapterData = await chapterRes.json();
                setChapters(prev => ({ ...prev, [i]: chapterData.content }));

                const percent = 10 + Math.round(((i + 1) / totalChapters) * 90);
                setProgress(percent);
            }

            setStatus('Génération terminée !');
            setIsGenerating(false);
            fetchHistory(); // Refresh history

        } catch (error) {
            console.error(error);
            setStatus(`Erreur: ${error.message}`);
            setIsGenerating(false);
        }
    };

    const generateCover = async () => {
        if (!book?.book_id) return;
        setIsGeneratingCover(true);
        try {
            const res = await fetch(`${API_BASE}/books/${book.book_id}/generate-cover`, { method: 'POST' });
            if (res.ok) {
                const data = await res.json();
                setBook(prev => ({ ...prev, cover_image: data.cover_url }));
                fetchHistory();
            } else {
                const errorData = await res.json();
                alert(`Erreur : ${errorData.detail}`);
            }
        } catch (e) {
            console.error("Cover generation failed", e);
            alert("Une erreur réseau est survenue lors de la génération de la couverture.");
        } finally {
            setIsGeneratingCover(false);
        }
    };

    const downloadBook = async (format = 'md') => {
        if (!book?.book_id) return;
        try {
            const endpoint = format === 'pdf' ? `/books/${book.book_id}/pdf` : `/download/${book.book_id}`;
            const res = await fetch(`${API_BASE}${endpoint}`);

            if (format === 'pdf') {
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${topic.replace(/\s+/g, '_')}.pdf`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            } else {
                const data = await res.json();
                const blob = new Blob([data.content], { type: 'text/markdown' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${topic.replace(/\s+/g, '_')}.md`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            }
        } catch (e) {
            console.error(`Échec du téléchargement ${format}`, e);
        }
    };

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [chapters, status]);

    const toggleSpeech = (text, index) => {
        if (isSpeaking && speakingChapterIndex === index) {
            window.speechSynthesis.cancel();
            setIsSpeaking(false);
            setSpeakingChapterIndex(null);
        } else {
            window.speechSynthesis.cancel();

            // Filter out markdown syntax for cleaner speech
            const cleanText = text.replace(/[#*`_~]/g, '');
            const utterance = new SpeechSynthesisUtterance(cleanText);

            // Try to find a French voice for better accent
            const voices = window.speechSynthesis.getVoices();
            const frVoice = voices.find(v => v.lang.startsWith('fr'));
            if (frVoice) utterance.voice = frVoice;

            utterance.onend = () => {
                setIsSpeaking(false);
                setSpeakingChapterIndex(null);
            };

            setIsSpeaking(true);
            setSpeakingChapterIndex(index);
            window.speechSynthesis.speak(utterance);
        }
    };

    const stopSpeech = () => {
        window.speechSynthesis.cancel();
        setIsSpeaking(false);
        setSpeakingChapterIndex(null);
    };

    return (
        <div className="flex h-screen bg-gray-900 text-white font-sans overflow-hidden">
            {/* Sidebar - History */}
            <aside className={`w-80 bg-gray-950 border-r border-gray-800 flex flex-col transition-all duration-300 z-20 ${showHistory ? 'translate-x-0' : '-translate-x-full fixed lg:relative lg:translate-x-0'}`}>
                <div className="p-6 border-b border-gray-800 flex items-center justify-between">
                    <h2 className="text-lg font-bold flex items-center gap-2">
                        <History className="w-5 h-5 text-blue-400" />
                        Bibliothèque
                    </h2>
                    <button onClick={startNewBook} className="p-2 hover:bg-gray-800 rounded-lg transition-colors border border-gray-700" title="Nouveau Livre">
                        <Plus className="w-5 h-5" />
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-2">
                    {history.map((h) => (
                        <button
                            key={h.book_id}
                            onClick={() => loadBook(h)}
                            className={`w-full text-left p-3 rounded-lg border transition-all ${book?.book_id === h.book_id ? 'bg-blue-600/20 border-blue-500' : 'bg-gray-900 border-gray-800 hover:border-gray-600'}`}
                        >
                            <p className="font-medium truncate">{h.title || h.topic}</p>
                            <p className="text-xs text-gray-500 mt-1">{h.outline.length} chapitres</p>
                        </button>
                    ))}
                    {history.length === 0 && (
                        <div className="text-center py-10 opacity-30">
                            <BookOpen className="w-10 h-10 mx-auto mb-2" />
                            <p className="text-sm">Aucun livre généré</p>
                        </div>
                    )}
                </div>
            </aside>

            {/* Main Content */}
            <div className="flex-1 flex flex-col relative">
                {/* Header */}
                <header className="flex items-center justify-between p-6 border-b border-gray-800 bg-gray-900/50 backdrop-blur sticky top-0 z-10 w-full">
                    <div className="flex items-center gap-3">
                        <button
                            className="lg:hidden p-2 hover:bg-gray-800 rounded-lg"
                            onClick={() => setShowHistory(!showHistory)}
                        >
                            <History className="w-5 h-5" />
                        </button>
                        <div className="p-2 bg-blue-600 rounded-lg">
                            <BookOpen className="w-6 h-6 text-white" />
                        </div>
                        <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-purple-400">
                            AI Book Maker
                        </h1>
                    </div>
                    {book && !isGenerating && (
                        <div className="flex items-center gap-2">
                            <button
                                onClick={() => downloadBook('md')}
                                className="flex items-center gap-2 px-3 py-2 bg-gray-800 hover:bg-gray-700 rounded-lg transition-colors text-xs font-medium border border-gray-700"
                            >
                                <Download className="w-3 h-3" /> .MD
                            </button>
                            <button
                                onClick={() => downloadBook('pdf')}
                                className="flex items-center gap-2 px-3 py-2 bg-red-600/20 text-red-400 hover:bg-red-600/30 rounded-lg transition-colors text-xs font-medium border border-red-500/30"
                            >
                                <FileText className="w-3 h-3" /> PDF
                            </button>
                            {Object.keys(chapters).length > 0 && !isSpeaking && (
                                <button
                                    onClick={() => toggleSpeech(Object.values(chapters).join('\n\n'), -1)}
                                    className="flex items-center gap-2 px-3 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-lg transition-colors text-xs font-medium shadow-lg shadow-blue-500/20"
                                >
                                    <Volume2 className="w-3 h-3" /> Écouter le livre
                                </button>
                            )}
                            {isSpeaking && (
                                <button
                                    onClick={stopSpeech}
                                    className="flex items-center gap-2 px-3 py-2 bg-gray-800 text-gray-200 hover:bg-gray-700 rounded-lg transition-colors text-xs font-medium border border-gray-700"
                                >
                                    <Square className="w-3 h-3 fill-current text-red-500" /> Arrêter l'audio
                                </button>
                            )}
                        </div>
                    )}
                </header>

                {/* Main Content Area */}
                <main className="flex-1 overflow-y-auto p-6 space-y-8 scroll-smooth max-w-5xl mx-auto w-full">
                    {!book && !isGenerating && (
                        <div className="flex flex-col items-center justify-center h-full text-center space-y-6 max-w-md mx-auto">
                            <div className="w-24 h-24 bg-blue-600/10 rounded-full flex items-center justify-center">
                                <BookOpen className="w-12 h-12 text-blue-500" />
                            </div>
                            <div className="space-y-2">
                                <h3 className="text-2xl font-bold">Bienvenue !</h3>
                                <p className="text-gray-400">Entrez un sujet ci-dessous pour commencer la création d'un nouveau livre complet généré par IA.</p>
                            </div>
                        </div>
                    )}

                    {book && (
                        <div className="space-y-10">
                            {/* Book Header & Cover */}
                            <div className="flex flex-col md:flex-row gap-8 items-start">
                                <div className="w-full md:w-64 flex-shrink-0">
                                    {book.cover_image ? (
                                        <div className="group relative aspect-[2/3] rounded-xl overflow-hidden shadow-2xl border border-gray-700">
                                            <img src={book.cover_image} alt="Cover" className="w-full h-full object-cover" />
                                            <button
                                                onClick={generateCover}
                                                disabled={isGeneratingCover}
                                                className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 text-xs font-bold"
                                            >
                                                {isGeneratingCover ? <Loader2 className="w-6 h-6 animate-spin" /> : <ImageIcon className="w-6 h-6" />}
                                                Régénérer la couverture
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            onClick={generateCover}
                                            disabled={isGeneratingCover}
                                            className="w-full aspect-[2/3] bg-gray-800/50 rounded-xl border-2 border-dashed border-gray-700 hover:border-blue-500 hover:bg-gray-800 transition-all flex flex-col items-center justify-center gap-3 text-gray-500 hover:text-blue-400 group"
                                        >
                                            {isGeneratingCover ? (
                                                <Loader2 className="w-8 h-8 animate-spin" />
                                            ) : (
                                                <>
                                                    <div className="p-4 bg-gray-900 rounded-full group-hover:scale-110 transition-transform">
                                                        <ImageIcon className="w-8 h-8" />
                                                    </div>
                                                    <span className="text-xs font-bold uppercase tracking-widest text-center px-4">Générer une couverture IA</span>
                                                </>
                                            )}
                                        </button>
                                    )}
                                </div>
                                <div className="flex-1 space-y-6">
                                    <div className="p-8 bg-gray-800/40 rounded-2xl border border-gray-700 backdrop-blur-sm h-full">
                                        <h2 className="text-3xl font-black mb-6 tracking-tight leading-tight">{book.title || book.topic}</h2>
                                        <h3 className="text-xs uppercase tracking-[0.2em] text-blue-400 font-bold mb-4">Sommaire</h3>
                                        <ul className="grid grid-cols-1 gap-y-2">
                                            {book.outline.map((chapter, idx) => (
                                                <li key={idx} className="group">
                                                    <a href={`#chapter-${idx}`} className={`flex items-start gap-4 p-2 rounded-lg transition-colors ${chapters[idx] ? 'text-gray-100 hover:bg-gray-700/50' : 'text-gray-500'}`}>
                                                        <span className="text-sm font-mono opacity-40 mt-0.5">{(idx + 1).toString().padStart(2, '0')}</span>
                                                        <span className="flex-1 font-medium">{chapter}</span>
                                                        {chapters[idx] && <ChevronRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity" />}
                                                    </a>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                </div>
                            </div>

                            {/* Chapters Render */}
                            <div className="space-y-12 pb-24">
                                {Object.entries(chapters).map(([idx, content]) => (
                                    <section
                                        key={idx}
                                        id={`chapter-${idx}`}
                                        className="space-y-6 scroll-mt-24 bg-gray-900/40 p-10 rounded-3xl border border-gray-800/50 hover:border-gray-700/50 transition-colors shadow-xl"
                                    >
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-3xl font-bold flex items-center gap-4">
                                                <span className="flex items-center justify-center w-12 h-12 rounded-2xl bg-blue-600/10 text-blue-500 text-xl border border-blue-500/20">
                                                    {parseInt(idx) + 1}
                                                </span>
                                                {book.outline[idx]}
                                            </h3>
                                            {chapters[idx] && (
                                                <button
                                                    onClick={() => toggleSpeech(chapters[idx], idx)}
                                                    className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all font-bold text-sm ${isSpeaking && speakingChapterIndex === idx ? 'bg-blue-600 text-white shadow-lg' : 'bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-white border border-gray-700'}`}
                                                >
                                                    {isSpeaking && speakingChapterIndex === idx ? (
                                                        <>
                                                            <Square className="w-4 h-4 fill-current" />
                                                            Arrêter
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Volume2 className="w-4 h-4" />
                                                            Écouter
                                                        </>
                                                    )}
                                                </button>
                                            )}
                                        </div>
                                        <div className="prose prose-invert prose-blue max-w-none text-gray-300 leading-relaxed text-lg">
                                            <ReactMarkdown>{chapters[idx] || "En attente de génération..."}</ReactMarkdown>
                                        </div>
                                    </section>
                                ))}
                                {isGenerating && (
                                    <div className="p-10 bg-gray-800/30 rounded-2xl border border-gray-700 border-dashed animate-pulse flex flex-col items-center justify-center min-h-[400px]">
                                        <Loader2 className="w-8 h-8 text-blue-500 animate-spin mb-4" />
                                        <p className="text-gray-500 font-medium">{status}</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    <div ref={bottomRef} className="h-4" />
                </main>

                {/* Input Area */}
                <footer className="p-6 border-t border-gray-800 bg-gray-900/95 backdrop-blur-xl w-full">
                    <div className="max-w-4xl mx-auto w-full">
                        {isGenerating && (
                            <div className="mb-6">
                                <div className="flex justify-between text-xs font-bold mb-2">
                                    <span className="text-blue-400 uppercase tracking-widest animate-pulse">{status}</span>
                                    <span className="font-mono">{progress}%</span>
                                </div>
                                <div className="h-1.5 bg-gray-800 rounded-full overflow-hidden">
                                    <div
                                        className="h-full bg-gradient-to-r from-blue-500 via-purple-500 to-blue-500 bg-[length:200%_auto] animate-gradient transition-all duration-700 ease-out"
                                        style={{ width: `${progress}%` }}
                                    />
                                </div>
                            </div>
                        )}

                        <div className="relative group">
                            <input
                                type="text"
                                value={topic}
                                onChange={(e) => setTopic(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && !isGenerating && generateBook()}
                                placeholder="Quel est le sujet de votre livre ? (ex: 'L'histoire du café')"
                                disabled={isGenerating}
                                className="w-full bg-gray-800/50 text-white placeholder-gray-500 px-6 py-5 pr-20 rounded-2xl border border-gray-700 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none transition-all disabled:opacity-50 disabled:cursor-not-allowed text-lg shadow-inner"
                            />
                            <button
                                onClick={generateBook}
                                disabled={isGenerating || !topic.trim()}
                                className="absolute right-3 top-3 bottom-3 px-4 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 rounded-xl transition-all flex items-center justify-center active:scale-95"
                            >
                                {isGenerating ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                            </button>
                        </div>
                    </div>
                </footer>
            </div>
        </div>
    );
}
