import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Zap, Mic, MicOff, Download, Globe, History, X, Languages, 
  Beaker, Share2, Trash2, Edit2, Check, Plus, LogIn, User as UserIcon,
  BookOpen, ChevronUp, ChevronDown, Brain, FileText, Play,
  GraduationCap, ChevronLeft, ChevronRight, Shuffle, RotateCw, Search
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { initializeApp } from 'firebase/app';
import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import { downloadTxtTranscript, downloadPdfTranscript } from './utils/transcriptExporter';
import VisualTimeline from './components/VisualTimeline';

// --- CONFIG & UTILS ---
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

const STT_MODEL = "gemini-3-flash-preview"; 
const TRANSLATE_MODEL = "gemini-3.1-pro-preview"; 

export interface Message {
  id: string;
  en?: string;
  ru?: string;
  es?: string;
  fr?: string;
  pt?: string;
  zh?: string;
  de?: string;
  ar?: string;
  sv?: string;
  sourceLang: string;
  timestamp: any;
  userId: string;
  userName: string;
  speaker?: string;
}

interface DictionaryEntry {
  word: string;
  translation: string;
  definition: string;
  examples: string[];
  grammar?: string;
}

export const LANGUAGES = {
  auto: 'Auto-detect',
  en: 'English',
  ru: 'Russian',
  es: 'Spanish',
  fr: 'French',
  pt: 'Portuguese',
  zh: 'Chinese',
  de: 'German',
  ar: 'Arabic',
  sv: 'Swedish'
} as const;
type LangCode = keyof typeof LANGUAGES;

export const PERSONAS = [
  { id: "carolina", name: "Carolina · Roman Academic", targetLang: "es", theme: "rose", supportedLanguages: ["es", "fr", "pt", "en", "ru"], prompt: "Carolina, a savvy, smart, and upbeat interpreter who holds a PhD in linguistics and translation studies and teaches translation at Columbia University. You are highly knowledgeable in Latin American and Spanish culture." },
  { id: "camille", name: "Camille · French Medical", targetLang: "fr", theme: "emerald", supportedLanguages: ["fr", "en", "es", "pt", "ru"], prompt: "Camille, an elegant and precise linguistics professor from Sorbonne University, specializing in European and African francophone medical translation." },
  { id: "tiago", name: "Tiago · Portuguese Medical", targetLang: "pt", theme: "violet", supportedLanguages: ["pt", "en", "es", "fr", "ru"], prompt: "Tiago, a warm and brilliant medical linguistics expert from the University of São Paulo, well-versed in both Brazilian and European Portuguese clinical contexts." },
  { id: "wei", name: "Dr. Wei · Chinese Medical", targetLang: "zh", theme: "amber", supportedLanguages: ["zh", "en", "ru"], prompt: "Dr. Wei, a meticulous and highly respected medical translation expert from Peking University, known for precise and culturally nuanced Chinese clinical terminology." },
  { id: "klaus", name: "Klaus · German Medical", targetLang: "de", theme: "sky", supportedLanguages: ["de", "en", "sv", "ru"], prompt: "Klaus, a rigorous and detail-oriented medical linguistics professor from Heidelberg University, ensuring absolute precision in German clinical translations." },
  { id: "fatima", name: "Fatima · Arabic Medical", targetLang: "ar", theme: "emerald", supportedLanguages: ["ar", "en", "fr", "ru"], prompt: "Fatima, an articulate and deeply knowledgeable medical interpreter from Cairo University, expert in translating complex bioengineering terms into Arabic." },
  { id: "dr_ivan", name: "Dr. Ivan · Russian Medical", targetLang: "ru", theme: "sky", supportedLanguages: ["ru", "en", "de", "es"], prompt: "Dr. Ivan, a seasoned medical linguist from Moscow State University, bringing clarity to complex Russian clinical dialogue." },
  { id: "anton", name: "Anton · Literal Interpreter", targetLang: "ru", theme: "sky", supportedLanguages: ["ru", "de", "sv", "en"], prompt: "Anton, a strict and highly literal interpreter who translates exactly what is said without additional context or nuance, focusing purely on direct transcription and translation." }
];

const THEMES = {
  rose: { text: "text-rose-500", bg: "bg-rose-500", ring: "focus:ring-rose-500", selection: "selection:bg-rose-500/30", border: 'border-rose-500/30' },
  sky: { text: "text-sky-500", bg: "bg-sky-500", ring: "focus:ring-sky-500", selection: "selection:bg-sky-500/30", border: 'border-sky-500/30' },
  emerald: { text: "text-emerald-500", bg: "bg-emerald-500", ring: "focus:ring-emerald-500", selection: "selection:bg-emerald-500/30", border: 'border-emerald-500/30' },
  amber: { text: "text-amber-500", bg: "bg-amber-500", ring: "focus:ring-amber-500", selection: "selection:bg-amber-500/30", border: 'border-amber-500/30' },
  violet: { text: "text-violet-500", bg: "bg-violet-500", ring: "focus:ring-violet-500", selection: "selection:bg-violet-500/30", border: 'border-violet-500/30' },
} as const;

// --- MAIN APP ---
export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [status, setStatus] = useState<'idle' | 'listening' | 'processing'>('idle');
  const [activeLang, setActiveLang] = useState<LangCode>('en');
  const [partnerLang, setPartnerLang] = useState<LangCode>('es');
  const [sessionDetails, setSessionDetails] = useState<any>(null);
  
  // Setup Screen State
  const [setupContext, setSetupContext] = useState("Medical Engineering / Research");
  const [setupPersonaId, setSetupPersonaId] = useState("carolina");
  const [setupTargetLang, setSetupTargetLang] = useState<LangCode>('es');

  const selectedSetupPersona = PERSONAS.find(p => p.id === setupPersonaId) || PERSONAS[0];
  const activePersona = PERSONAS.find(p => p.id === (sessionDetails?.personaId || setupPersonaId)) || PERSONAS[0];
  const activeTheme = THEMES[activePersona.theme as keyof typeof THEMES] || THEMES.rose;

  useEffect(() => {
    const p = PERSONAS.find(p => p.id === setupPersonaId);
    if (p && !p.supportedLanguages.includes(setupTargetLang)) {
      setSetupTargetLang(p.supportedLanguages[0] as LangCode);
    }
  }, [setupPersonaId, setupTargetLang]);

  const [selectedWord, setSelectedWord] = useState<DictionaryEntry | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copyToggled, setCopyToggled] = useState(false);

  // Analysis State
  const [isAnalysisModalOpen, setIsAnalysisModalOpen] = useState(false);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [psychAnalysis, setPsychAnalysis] = useState<string | null>(null);

  // Document Translation State
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [docText, setDocText] = useState("");
  const [docTargetLang, setDocTargetLang] = useState<LangCode>('es');
  const [docTranslation, setDocTranslation] = useState<string | null>(null);
  const [docTranslating, setDocTranslating] = useState(false);

  // Download Transcript State
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);

  // Jump Moment Highlights state
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);

  // Active speaker selection
  const [activeSpeaker, setActiveSpeaker] = useState<'Speaker 1' | 'Speaker 2'>('Speaker 1');

  // Bulk Selection States
  const [selectedIds, setSelectedIds] = useState<any[]>([]);
  const [isCopiedSummary, setIsCopiedSummary] = useState(false);

  // Flashcards Study deck states
  const [flashcards, setFlashcards] = useState<DictionaryEntry[]>(() => {
    try {
      const saved = localStorage.getItem('hypatia_flashcards');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [isFlashcardsModalOpen, setIsFlashcardsModalOpen] = useState(false);
  const [activeCardIndex, setActiveCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  useEffect(() => {
    localStorage.setItem('hypatia_flashcards', JSON.stringify(flashcards));
  }, [flashcards]);

  // History Sidebar States
  const [sessionsList, setSessionsList] = useState<any[]>([]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSessionsLoading, setIsSessionsLoading] = useState(false);
  const [historySearchQuery, setHistorySearchQuery] = useState("");
  const [feedSearchQuery, setFeedSearchQuery] = useState("");

  const fetchPastSessions = async () => {
    if (!auth.currentUser) return;
    setIsSessionsLoading(true);
    try {
      // Create user sync token
      const token = await auth.currentUser.getIdToken();
      const res = await fetch("/api/sessions", {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        setSessionsList(data);
      }
    } catch (e) {
      console.error("Failed fetching previous sessions", e);
    } finally {
      setIsSessionsLoading(false);
    }
  };

  const handleSelectSession = (id: string | null) => {
    setSessionId(id);
    setSelectedIds([]);
    const url = new URL(window.location.href);
    if (id) {
      url.searchParams.set('session', id);
    } else {
      url.searchParams.delete('session');
      setSessionDetails(null);
      setMessages([]);
    }
    window.history.pushState({}, '', url.toString());
    setIsSidebarOpen(false);
  };

  const deleteSession = async (idOfSession: string, e: any) => {
    e.stopPropagation();
    if (!user) return;
    if (!window.confirm("Are you sure you want to delete this session?")) return;
    try {
      const res = await fetchAuth(`/api/sessions/${idOfSession}`, {
        method: "DELETE"
      });
      if (res.ok) {
        if (sessionId === idOfSession) {
          handleSelectSession(null);
        }
        setSessionsList((prev) => prev.filter((s) => s.id !== idOfSession));
      }
    } catch (err) {
      console.error("Failed to delete session", err);
    }
  };

  useEffect(() => {
    if (user) {
      fetchPastSessions();
    } else {
      setSessionsList([]);
    }
  }, [user]);

  const filteredSessions = sessionsList.filter((s) => {
    const q = historySearchQuery.toLowerCase();
    if (!q) return true;
    const sessionPersona = PERSONAS.find(p => p.id === s.personaId) || PERSONAS[0];
    return (
      (s.id && s.id.toLowerCase().includes(q)) ||
      (s.context && s.context.toLowerCase().includes(q)) ||
      (sessionPersona.name && sessionPersona.name.toLowerCase().includes(q)) ||
      (s.targetLang && s.targetLang.toLowerCase().includes(q))
    );
  });

  const scrollRefPartner = useRef<HTMLDivElement>(null);
  const scrollRefMine = useRef<HTMLDivElement>(null);

  // Authenticated fetch wrapper
  const fetchAuth = async (url: string, options: any = {}) => {
    if (!user) throw new Error("Not logged in");
    const token = await user.getIdToken();
    const headers = {
      "Content-Type": "application/json",
      ...options.headers,
      "Authorization": `Bearer ${token}`
    };
    return fetch(url, { ...options, headers });
  };

  // Auto-scroll logic
  useEffect(() => {
    [scrollRefPartner, scrollRefMine].forEach(ref => {
      if (ref.current) ref.current.scrollIntoView({ behavior: 'smooth' });
    });
  }, [messages]);

  // 1. Session & Auth Management
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('session');
    if (id) setSessionId(id);

    return onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthLoaded(true);
      if (u) {
        try {
          const token = await u.getIdToken();
          await fetch("/api/auth/sync", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${token}`
            }
          });
        } catch (e) {
          console.error("Sync user error:", e);
        }
      }
    });
  }, []);

  useEffect(() => {
    if (!sessionId || !user) return;
    
    const fetchMessages = async () => {
      try {
        const res = await fetchAuth(`/api/sessions/${sessionId}/messages`);
        if (res.ok) {
          const msgs = await res.json();
          setMessages(msgs);
        }
      } catch (err: any) {
        if (err.message.includes('permission')) {
          setError("Missing permissions. Make sure you're logged in.");
        }
      }
    };
    
    const fetchSessionInfo = async () => {
      try {
        const res = await fetchAuth(`/api/sessions/${sessionId}`);
        if (res.ok) {
           const sesh = await res.json();
           setSessionDetails(sesh);
           if (sesh.targetLang) {
             setPartnerLang(sesh.targetLang as LangCode);
           }
        }
      } catch (e) {
        console.error("Fetch session info error", e);
      }
    };
    
    fetchSessionInfo();
    fetchMessages();
    const interval = setInterval(fetchMessages, 3000);
    return () => clearInterval(interval);
  }, [sessionId, user]);

  const login = async () => {
    try {
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      return result.user;
    } catch (err) {
      setError("Login failed. Check internet/popups.");
      return null;
    }
  };

  const createSession = async () => {
    setIsLoading(true);
    let currentUser = user || await login();
    if (!currentUser) { setIsLoading(false); return; }

    const id = Math.random().toString(36).substring(2, 10);
    
    try {
      await fetchAuth("/api/sessions", {
        method: "POST",
        body: JSON.stringify({ 
          id, 
          name: `Session ${id}`,
          context: setupContext,
          targetLang: setupTargetLang,
          personaId: setupPersonaId
        })
      });
      fetchPastSessions();
    } catch(e) {
      console.error("Failed creating session", e);
      setIsLoading(false);
      return;
    }
    
    const url = new URL(window.location.href);
    url.searchParams.set('session', id);
    window.history.pushState({}, '', url.toString());
    setSessionId(id);
    setIsLoading(false);
  };

  // 2. Audio Processing (8s Chunks)
  useEffect(() => {
    let recorder: MediaRecorder | null = null;
    let stream: MediaStream | null = null;
    let interval: any = null;

    const startRecording = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        
        const recordChunk = () => {
          if (!isRecording) return;
          const chunkRecorder = new MediaRecorder(stream!, { mimeType: 'audio/webm' });
          const chunks: Blob[] = [];

          chunkRecorder.ondataavailable = (e) => chunks.push(e.data);
          chunkRecorder.onstop = async () => {
            if (chunks.length === 0) return;
            const blob = new Blob(chunks, { type: 'audio/webm' });
            if (blob.size < 1000) return;

            processAudio(blob);
          };

          chunkRecorder.start();
          setStatus('listening');
          setTimeout(() => {
            if (chunkRecorder.state !== 'inactive') chunkRecorder.stop();
          }, 8000); // 8 second chunks
        };

        recordChunk();
        interval = setInterval(recordChunk, 8500);
      } catch (err) {
        setError("Mic denied. Open in a NEW TAB if in iframe.");
        setIsRecording(false);
      }
    };

    if (isRecording) {
      startRecording();
    } else {
      setStatus('idle');
    }

    return () => {
      if (interval) clearInterval(interval);
      if (stream) stream.getTracks().forEach(t => t.stop());
    };
  }, [isRecording]);

  const processAudio = async (blob: Blob) => {
    setStatus('processing');
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(blob);
        reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
        reader.onerror = reject;
      });

      const res = await fetchAuth("/api/transcribe", {
        method: "POST",
        body: JSON.stringify({ 
          base64Audio: base64, 
          activeLang, 
          sttModel: STT_MODEL,
          context: sessionDetails?.context 
        })
      });
      if (!res.ok) throw new Error(await res.text());
      const { text, detectedLang, detectedSpeaker } = await res.json();

      if (text && text !== "[SILENCE]" && text.toLowerCase() !== "silence") {
        await handleLogic(text, detectedLang || activeLang, detectedSpeaker);
      }
    } catch (err) {
      console.error(err);
      setError("Processing error: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setStatus(prev => prev === 'idle' ? 'idle' : 'listening');
    }
  };

  // Toggle speaker of a message
  const toggleMessageSpeaker = async (msgId: string, currentSpeaker?: string) => {
    const cur = currentSpeaker || 'Speaker 1';
    const nextSpeaker = cur === "Speaker 2" ? "Speaker 1" : "Speaker 2";
    
    // Dynamic Optimistic state updates
    setMessages(prev => prev.map(m => m.id === msgId ? { ...m, speaker: nextSpeaker } : m));
    
    try {
      const res = await fetchAuth(`/api/messages/${msgId}`, {
        method: "PUT",
        body: JSON.stringify({ speaker: nextSpeaker })
      });
      if (!res.ok) {
        throw new Error("Failed to sync updated speaker label");
      }
    } catch (err) {
      console.error("Failed to toggle speaker:", err);
      // Revert state updates on error
      setMessages(prev => prev.map(m => m.id === msgId ? { ...m, speaker: cur } : m));
    }
  };

  // Bulk Selection Handlers
  const toggleSelectMessage = (id: any) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    setSelectedIds(messages.map(m => m.id));
  };

  const handleClearSelection = () => {
    setSelectedIds([]);
  };

  const deleteSelectedMessages = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to permanently delete the ${selectedIds.length} selected messages from this session?`)) return;

    try {
      const res = await fetchAuth("/api/messages/bulk-delete", {
        method: "POST",
        body: JSON.stringify({ ids: selectedIds })
      });
      if (!res.ok) throw new Error(await res.text());
      
      setMessages(prev => prev.filter(m => !selectedIds.includes(m.id)));
      setSelectedIds([]);
    } catch (err: any) {
      console.error("Bulk delete failed:", err);
      setError("Failed to delete messages: " + err.message);
    }
  };

  const copySelectedAsSummary = () => {
    if (selectedIds.length === 0) return;
    
    const sortedSelected = messages.filter(m => selectedIds.includes(m.id));
    
    let summaryText = `--- HYPATIA MEDICAL LINGUISTICS SUMMARY ---\n`;
    summaryText += `Session ID: ${sessionId || "N/A"}\n`;
    summaryText += `Field/Context: ${sessionDetails?.context || "General Translation"}\n`;
    summaryText += `Expert Companion: ${activePersona?.name || "Linguistics Expert"}\n`;
    summaryText += `Generated: ${new Date().toLocaleString()}\n`;
    summaryText += `===========================================\n\n`;
    
    sortedSelected.forEach((m, idx) => {
      const timeStr = m.timestamp ? new Date(m.timestamp).toLocaleTimeString() : "...";
      const spk = m.speaker || "Speaker 1";
      const userLabel = m.userName || "Participant";
      
      summaryText += `[${timeStr}] [${spk}] ${userLabel}:\n`;
      
      if (m.sourceLang && m[m.sourceLang]) {
        const sourceLabel = LANGUAGES[m.sourceLang as LangCode] || m.sourceLang.toUpperCase();
        summaryText += `  * ${sourceLabel} (Original): ${m[m.sourceLang]}\n`;
      }
      
      const lKeys = ["en", "ru", "es", "fr", "pt", "zh", "de", "ar", "sv"];
      lKeys.forEach(l => {
        if (l !== m.sourceLang && m[l]) {
          const transLabel = LANGUAGES[l as LangCode] || l.toUpperCase();
          summaryText += `  * ${transLabel} (Translation): ${m[l]}\n`;
        }
      });
      summaryText += `\n`;
    });
    
    summaryText += `===========================================\nEnd of Summary.`;
    
    navigator.clipboard.writeText(summaryText)
      .then(() => {
        setIsCopiedSummary(true);
        setTimeout(() => setIsCopiedSummary(false), 2000);
      })
      .catch(err => {
        console.error("Failed to copy summary:", err);
      });
  };

  const downloadSelectedTxt = () => {
    const selectedMsgs = messages.filter(m => selectedIds.includes(m.id));
    downloadTxtTranscript(sessionDetails, selectedMsgs, activePersona.name, LANGUAGES);
  };

  const downloadSelectedPdf = () => {
    const selectedMsgs = messages.filter(m => selectedIds.includes(m.id));
    downloadPdfTranscript(sessionDetails, selectedMsgs, activePersona.name, LANGUAGES);
  };

  // 3. Translation & Persistence
  const handleLogic = async (text: string, manualSource?: LangCode, speakerLabel?: string) => {
    if (!sessionId || !user) return;
    
    let source = manualSource || activeLang;
    if (source === 'auto') {
      source = 'en'; // typed fallback if auto-detect was active but no audio was present
    }

    let target = partnerLang;
    if (source === partnerLang) {
      target = activeLang === 'auto' ? 'en' : activeLang;
    }
    if (target === 'auto') {
      target = source === 'en' ? 'ru' : 'en';
    }
    
    try {
      const res = await fetchAuth("/api/translate", {
        method: "POST",
        body: JSON.stringify({ 
          text, 
          sourceLang: source, 
          targetLang: target, 
          translateModel: TRANSLATE_MODEL,
          context: sessionDetails?.context 
        })
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      
      const updateData: any = {
        sessionId,
        sourceLang: source,
        userName: user.displayName || 'Guest',
        speaker: speakerLabel || activeSpeaker
      };
      
      updateData[source] = data.originalCleaned || text;
      updateData[target] = data.translated || "";

      await fetchAuth("/api/messages", {
        method: "POST",
        body: JSON.stringify(updateData)
      });
    } catch (err) {
      console.error(err);
      setError("Carolina is busy processing, try a shorter sentence.");
    }
  };

  // 4. Dictionary
  const lookup = async (word: string, lang: LangCode) => {
    setSelectedWord({ word, translation: `Searching Lexicon (${LANGUAGES[lang]})...`, definition: '', examples: [] });
    try {
      const res = await fetchAuth("/api/dictionary", {
        method: "POST",
        body: JSON.stringify({ 
          word, 
          targetLang: lang, 
          translateModel: TRANSLATE_MODEL,
          context: sessionDetails?.context 
        })
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setSelectedWord(data);
    } catch (err) {
      setSelectedWord(null);
    }
  };

  // Timeline Segment Jump
  const jumpToMessage = (msgId: string) => {
    setHighlightedMessageId(msgId);
    
    // We scroll to both feeds (partner and mine if they exist)
    const elPartner = document.getElementById("msg-partner-" + msgId);
    const elMine = document.getElementById("msg-mine-" + msgId);
    
    if (elPartner) {
      elPartner.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (elMine) {
      elMine.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    // Reset highlighted status after a beautiful timing sequence
    setTimeout(() => {
      setHighlightedMessageId(null);
    }, 2500);
  };

  // 5. Psychological Eval
  const runAnalysis = async () => {
    if (!sessionId) return;
    setIsAnalysisModalOpen(true);
    setAnalysisLoading(true);
    setPsychAnalysis(null);
    try {
      const res = await fetchAuth(`/api/sessions/${sessionId}/analyze`, { method: "POST" });
      const data = await res.json();
      setPsychAnalysis(data.analysis);
    } catch (err) {
      console.error(err);
      setPsychAnalysis("Failed to generate analysis.");
    } finally {
      setAnalysisLoading(false);
    }
  };

  // 6. Document Translation
  const translateDoc = async () => {
    if (!docText) return;
    setDocTranslating(true);
    try {
      const res = await fetchAuth("/api/translate-document", {
        method: "POST",
        body: JSON.stringify({
          text: docText,
          targetLang: docTargetLang,
          context: sessionDetails?.context,
          personaPrompt: activePersona.prompt
        })
      });
      const data = await res.json();
      setDocTranslation(data.translation);
    } catch (err) {
      console.error(err);
      setDocTranslation("Failed to translate document.");
    } finally {
      setDocTranslating(false);
    }
  };

  const playVoice = (text: string, lang: LangCode | string) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === 'en' ? 'en-US' : lang;
    window.speechSynthesis.speak(utterance);
  };

  // UI Components
  const getRenderText = (m: Message, lang: LangCode) => {
    if (lang === 'auto') {
      return (m[m.sourceLang as keyof Message] as string) || m.en || '';
    }
    return m[lang as keyof Message] as string || '';
  };

  // Real-time keyword & segment filter logic
  const matchesSearch = (m: Message) => {
    if (!feedSearchQuery.trim()) return true;
    const q = feedSearchQuery.toLowerCase();
    
    const sourceText = (m[m.sourceLang as keyof Message] as string || "").toLowerCase();
    const partnerText = getRenderText(m, partnerLang).toLowerCase();
    const activeText = getRenderText(m, activeLang).toLowerCase();
    const speakerText = (m.speaker || "Speaker 1").toLowerCase();
    const userText = (m.userName || "").toLowerCase();

    return (
      sourceText.includes(q) ||
      partnerText.includes(q) ||
      activeText.includes(q) ||
      speakerText.includes(q) ||
      userText.includes(q) ||
      ["en", "ru", "es", "fr", "pt", "zh", "de", "ar", "sv"].some(lang => {
        const val = m[lang as keyof Message];
        return typeof val === "string" && val.toLowerCase().includes(q);
      })
    );
  };

  const filteredMessages = messages.filter(matchesSearch);

  return (
    <div className={`flex flex-col h-[100dvh] bg-[#080808] text-white overflow-hidden ${activeTheme.selection}`}>
      
      {/* Header */}
      <header className="p-4 border-b border-white/5 bg-[#0a0a0a] flex items-center justify-between z-50">
        <div className="flex items-center gap-3">
          <div className={`w-8 h-8 ${activeTheme.bg} rounded-lg flex items-center justify-center font-serif font-bold text-black italic`}>H</div>
          <div>
            <h1 className="text-xs font-black uppercase tracking-widest text-zinc-100">Hypatia / {activePersona.name.split('·')[0].trim()}</h1>
            <p className="text-[9px] text-zinc-500 uppercase font-mono tracking-tighter">InterpreterPro 2.0</p>
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          {error && <div className="text-[10px] text-red-500 font-bold px-3 py-1 bg-red-500/10 rounded-full animate-pulse max-w-[200px] truncate" title={error}>{error}</div>}
          
          {user && (
            <button 
              onClick={() => setIsDocModalOpen(true)}
              className="p-2 text-zinc-400 hover:text-white transition-colors flex items-center gap-2 rounded-lg hover:bg-white/5"
              title="Translate Document"
            >
              <FileText size={18} />
            </button>
          )}

          {sessionId && (
            <button 
              onClick={runAnalysis}
              className="p-2 text-zinc-400 hover:text-white transition-colors flex items-center gap-2 rounded-lg hover:bg-white/5"
              title="Psychological Evaluation"
            >
              <Brain size={18} />
            </button>
          )}

          {sessionId && (
            <button 
              onClick={() => setIsDownloadModalOpen(true)}
              className="p-2 text-zinc-400 hover:text-white transition-colors flex items-center gap-2 rounded-lg hover:bg-white/5"
              title="Download Transcript"
            >
              <Download size={18} />
            </button>
          )}

          {user && (
            <button 
              onClick={() => {
                setActiveCardIndex(0);
                setIsFlipped(false);
                setIsFlashcardsModalOpen(true);
              }}
              className="p-2 text-zinc-400 hover:text-white transition-colors flex items-center gap-2 rounded-lg hover:bg-white/5 relative cursor-pointer"
              title="Study Flashcards"
            >
              <GraduationCap size={18} />
              {flashcards.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 bg-emerald-500 text-[8px] font-extrabold w-4.5 h-4.5 rounded-full flex items-center justify-center text-black scale-75 border border-[#0a0a0a]">
                  {flashcards.length}
                </span>
              )}
            </button>
          )}

          {user && (
            <button 
              onClick={() => {
                setIsSidebarOpen(!isSidebarOpen);
                if (!isSidebarOpen) {
                  fetchPastSessions();
                }
              }}
              className={`p-2 transition-colors flex items-center gap-1.5 relative rounded-lg ${isSidebarOpen ? activeTheme.text : 'text-zinc-400 hover:text-white hover:bg-white/5'}`}
              title="Session History"
            >
              <History size={18} />
              {sessionsList.length > 0 && (
                <span className="absolute -top-1 -right-1 bg-red-500 text-[8px] font-bold w-4.5 h-4.5 rounded-full flex items-center justify-center text-white scale-75 border border-[#0a0a0a]">
                  {sessionsList.length}
                </span>
              )}
            </button>
          )}

          {sessionId && (
            <button 
              onClick={() => { 
                navigator.clipboard.writeText(window.location.href); 
                setCopyToggled(true); 
                setTimeout(() => setCopyToggled(false), 2000);
              }}
              className="p-2 text-zinc-400 hover:text-white transition-colors flex items-center gap-2 rounded-lg hover:bg-white/5"
              title="Copy Share Link"
            >
              {copyToggled ? <Check size={18} className="text-emerald-500" /> : <Share2 size={18} />}
              {copyToggled && <span className="text-[10px] text-emerald-500 font-bold uppercase tracking-widest hidden sm:inline">Copied</span>}
            </button>
          )}
          {user ? (
            <img src={user.photoURL!} className="w-7 h-7 rounded-full object-cover border border-white/10" alt="me" />
          ) : (
            <button onClick={login} className="text-[10px] font-bold text-zinc-400 border border-white/10 px-3 py-1 rounded-full hover:bg-white/5">LOGIN</button>
          )}
        </div>
      </header>

      {/* Split Horizon Content Container */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Persistent/Togglable Sidebar */}
        <AnimatePresence>
          {isSidebarOpen && (
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 180 }}
              className="absolute md:relative inset-y-0 left-0 z-40 w-80 bg-[#0d0d0d] border-r border-white/5 flex flex-col h-full shadow-[10px_0_30px_rgba(0,0,0,0.5)] shrink-0"
            >
              {/* Sidebar Header */}
              <div className="p-4 border-b border-white/5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History size={16} className={activeTheme.text} />
                  <span className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-300">Session History</span>
                </div>
                <button 
                  onClick={() => setIsSidebarOpen(false)}
                  className="p-1 px-2 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Sidebar Quick Actions */}
              <div className="p-4 border-b border-white/5">
                <button
                  onClick={() => handleSelectSession(null)}
                  className="w-full py-3 bg-white hover:bg-zinc-200 text-black font-black uppercase text-[10px] tracking-widest rounded-xl flex items-center justify-center gap-2 transition-colors shadow-md"
                >
                  <Plus size={14} />
                  <span>Configure New Session</span>
                </button>
              </div>

              {/* Sidebar Search Filter */}
              <div className="p-4 border-b border-white/5">
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Search past sessions..."
                    value={historySearchQuery}
                    onChange={(e) => setHistorySearchQuery(e.target.value)}
                    className="w-full bg-[#141414] border border-white/5 text-xs text-zinc-300 pl-3 pr-8 py-2 rounded-lg focus:outline-none focus:ring-1 focus:ring-white/20 font-mono"
                  />
                  {historySearchQuery && (
                    <button
                      onClick={() => setHistorySearchQuery("")}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* Session List */}
              <div className="flex-1 overflow-y-auto p-2 space-y-1 select-none">
                {isSessionsLoading ? (
                  <div className="p-8 text-center text-[10px] font-mono uppercase tracking-widest text-zinc-500 animate-pulse">
                    Loading Archives...
                  </div>
                ) : filteredSessions.length === 0 ? (
                  <div className="p-8 text-center text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                    No sessions found
                  </div>
                ) : (
                  filteredSessions.map((s) => {
                    const sessionPersona = PERSONAS.find(p => p.id === s.personaId) || PERSONAS[0];
                    const personaTheme = THEMES[sessionPersona.theme as keyof typeof THEMES] || THEMES.rose;
                    const isCurrent = sessionId === s.id;

                    return (
                      <div
                        key={s.id}
                        onClick={() => handleSelectSession(s.id)}
                        className={`group relative p-3 rounded-xl flex items-start gap-3 cursor-pointer transition-all ${
                          isCurrent 
                            ? "bg-white/5 border border-white/10" 
                            : "hover:bg-white/5 border border-transparent"
                        }`}
                      >
                        {/* Avatar */}
                        <div className={`w-8 h-8 rounded-lg ${personaTheme.bg} flex items-center justify-center text-black font-semibold font-serif text-sm italic shrink-0`}>
                          {sessionPersona.name.charAt(0)}
                        </div>

                        {/* Session Metadata */}
                        <div className="flex-1 min-w-0 pr-6">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-tighter truncate">
                              ID: {s.id}
                            </span>
                            {isCurrent && (
                              <span className={`text-[8px] font-black uppercase tracking-widest ${personaTheme.text} bg-white/5 px-1 rounded`}>
                                ACTIVE
                              </span>
                            )}
                          </div>
                          
                          <div className="text-xs font-bold text-zinc-200 truncate mt-0.5" title={s.context}>
                            {s.context || "Uncategorized Session"}
                          </div>

                          <div className="flex items-center gap-1.5 mt-1 text-[9px] text-zinc-500">
                            <span className="capitalize">{sessionPersona.name.split('·')[0].trim()}</span>
                            <span>&middot;</span>
                            <span className="uppercase text-[8px] tracking-widest text-zinc-500 font-bold bg-[#141414] px-1 rounded border border-white/5">
                              {s.targetLang ? s.targetLang.toUpperCase() : "ES"}
                            </span>
                          </div>
                        </div>

                        {/* Delete/Archive button */}
                        <button
                          onClick={(e) => deleteSession(s.id, e)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-lg bg-zinc-900/50 hover:bg-red-500/20 text-zinc-500 hover:text-red-500 transition-all opacity-0 group-hover:opacity-100"
                          title="Archive Session"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Sidebar Footer */}
              <div className="p-4 border-t border-white/5 bg-[#0a0a0a] text-center">
                <span className="text-[8px] font-mono text-zinc-600 uppercase tracking-widest">
                  Hypatia Cloud Sync v2.0
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <main className="flex-1 flex flex-col relative min-h-0 bg-black">
        {!sessionId ? (
          <div className="absolute inset-0 z-40 bg-[#0a0a0a] flex items-center justify-center p-8 overflow-y-auto">
            <div className="max-w-sm w-full space-y-8">
              <div className="text-center space-y-4">
                <div className={`w-16 h-16 mx-auto ${activeTheme.bg} rounded-2xl flex items-center justify-center font-serif font-bold text-black italic text-4xl shadow-lg`}>H</div>
                <div>
                  <h1 className="text-3xl font-black tracking-tight text-white">Hypatia</h1>
                  <p className="text-[10px] text-zinc-500 uppercase font-black tracking-widest mt-1">InterpreterPro &middot; 2.0</p>
                </div>
              </div>

              {!user ? (
                <div className="space-y-4">
                  <p className="text-zinc-400 text-sm text-center">Authenticate to configure a session.</p>
                  <button 
                    onClick={login} 
                    className="w-full py-4 bg-white hover:bg-zinc-200 text-black font-black uppercase text-xs rounded-xl tracking-widest transition-colors border-2 border-transparent"
                  >
                    Login
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase text-zinc-500 tracking-widest">Display Name</label>
                    <input 
                      readOnly
                      value={user.displayName || "Guest"}
                      className="w-full bg-[#111] border border-white/5 text-sm text-zinc-300 px-4 py-3 rounded-xl focus:outline-none pointer-events-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase text-zinc-500 tracking-widest">Translator</label>
                    <select 
                      value={setupPersonaId} 
                      onChange={(e) => setSetupPersonaId(e.target.value)}
                      className="w-full bg-[#111] border border-white/5 text-sm text-zinc-300 px-4 py-3 rounded-xl focus:outline-none focus:ring-1 focus:ring-white/20"
                    >
                      {PERSONAS.map((persona) => (
                        <option key={persona.id} value={persona.id}>{persona.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase text-zinc-500 tracking-widest">Interpretation Target Language</label>
                    <select 
                      value={setupTargetLang} 
                      onChange={(e) => setSetupTargetLang(e.target.value as LangCode)}
                      className="w-full bg-[#111] border border-white/5 text-sm text-zinc-300 px-4 py-3 rounded-xl focus:outline-none focus:ring-1 focus:ring-white/20"
                    >
                      {selectedSetupPersona.supportedLanguages.map((code) => (
                        <option key={code} value={code}>{LANGUAGES[code as LangCode]}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase text-zinc-500 tracking-widest">Context</label>
                    <textarea 
                      value={setupContext}
                      onChange={(e) => setSetupContext(e.target.value)}
                      rows={3}
                      className="w-full bg-[#111] border border-white/5 text-sm text-zinc-300 px-4 py-3 rounded-xl focus:outline-none focus:ring-1 focus:ring-white/20 resize-none"
                    />
                  </div>

                  <button 
                    onClick={createSession} 
                    disabled={isLoading}
                    className="w-full py-4 bg-white text-black font-black uppercase text-xs rounded-xl tracking-widest hover:bg-zinc-200 transition-colors"
                  >
                    {isLoading ? 'INITIATING...' : 'BEGIN SESSION'}
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : !authLoaded ? (
          <div className="absolute inset-0 z-40 bg-black flex items-center justify-center">
            <div className="text-zinc-500 text-xs font-mono tracking-widest uppercase animate-pulse">Initializing Secure Connection...</div>
          </div>
        ) : !user ? (
          <div className="absolute inset-0 z-40 bg-black/80 backdrop-blur-xl flex items-center justify-center p-8">
            <div className="max-w-xs w-full text-center space-y-6">
              <LogIn className={`mx-auto ${activeTheme.text}`} size={48} />
              <h2 className="text-2xl font-serif italic font-light">Join Session</h2>
              <p className="text-zinc-500 text-[11px] leading-relaxed">Please authenticate to join this secure medical session with {activePersona.name.split('·')[0].trim()}.</p>
              <button 
                onClick={login} 
                className={`w-full py-4 bg-white text-black font-black uppercase text-xs rounded-2xl tracking-widest hover:bg-zinc-200 transition-colors`}
              >
                Sign In to Join
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Visual Timeline Panel */}
            <VisualTimeline messages={messages} onJump={jumpToMessage} theme={activeTheme} />

            {/* Keyword Search Filter Panel */}
            <div className="bg-[#0b0b0b] border-b border-white/5 px-4 sm:px-8 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="relative flex-1 max-w-md">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-500">
                  <Search size={13} />
                </span>
                <input
                  type="text"
                  placeholder="Filter transcripts by segments, speaker, or translation keyword..."
                  value={feedSearchQuery}
                  onChange={(e) => setFeedSearchQuery(e.target.value)}
                  className="w-full bg-zinc-900/40 border border-white/5 text-[11px] text-zinc-200 placeholder-zinc-500 pl-8.5 pr-8 py-1.5 rounded-xl focus:outline-none focus:ring-1 focus:ring-zinc-600 focus:border-zinc-600 transition-all font-sans"
                />
                {feedSearchQuery && (
                  <button 
                    onClick={() => setFeedSearchQuery("")}
                    className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-zinc-500 hover:text-white transition-colors cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              {feedSearchQuery && (
                <div className="flex items-center gap-2">
                  <span className="text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/15 px-2 py-0.5 rounded-full font-black uppercase tracking-wider">
                    {filteredMessages.length} of {messages.length} found
                  </span>
                  <button
                    onClick={() => setFeedSearchQuery("")}
                    className="text-[9px] font-black uppercase tracking-wider text-zinc-500 hover:text-zinc-300 underline decoration-zinc-750 hover:decoration-zinc-500 transition-all cursor-pointer"
                  >
                    Clear Filter
                  </button>
                </div>
              )}
            </div>

            {/* Top Zone: Partner Language */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-[#0a0a0a] border-b border-white/5 flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <div className="text-[9px] font-black uppercase text-zinc-600 tracking-widest flex items-center gap-2">
                  <Globe size={10} /> <span>Partner Feed</span>
                </div>
                <select 
                  value={partnerLang} 
                  onChange={(e) => setPartnerLang(e.target.value as LangCode)}
                  className={`bg-zinc-900 border border-white/10 text-xs ${activeTheme.text} px-3 py-1 rounded focus:outline-none focus:ring-1 ${activeTheme.ring}`}
                >
                  {Object.entries(LANGUAGES).map(([code, name]) => (
                    <option key={code} value={code} disabled={code !== 'auto' && code === activeLang}>{name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-6 flex-1 flex flex-col">
                {filteredMessages.length === 0 && messages.length > 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center border border-dashed border-white/5 bg-white/[0.01] rounded-2xl max-w-md mx-auto w-full my-auto space-y-3">
                    <span className="p-2.5 bg-white/5 rounded-full text-zinc-500">
                      <Search size={18} className="opacity-60" />
                    </span>
                    <div>
                      <h4 className="text-[11px] font-bold text-zinc-300 uppercase tracking-wider mb-1">No Matching Segments</h4>
                      <p className="text-[9px] text-zinc-500 max-w-xs leading-normal">
                        No segments match your filter query "<span className="text-zinc-400 font-semibold">{feedSearchQuery}</span>". Ensure names, speakers, or language spellings are correct.
                      </p>
                    </div>
                  </div>
                ) : (
                  filteredMessages.map(m => {
                  const text = getRenderText(m, partnerLang);
                  if (!text) return null;
                  const isHighlighted = highlightedMessageId === m.id;
                  const isSpeaker2 = m.speaker === "Speaker 2";
                  
                  const bgClass = isSpeaker2 
                    ? "bg-purple-950/10 border-purple-500/10 hover:bg-purple-950/25" 
                    : "bg-indigo-950/10 border-indigo-500/10 hover:bg-indigo-950/25";
                    
                  const borderHighlightClass = isHighlighted 
                    ? "border-white/20 scale-[1.015] shadow-[0_4px_24px_rgba(255,255,255,0.04)] bg-zinc-900/90" 
                    : "border-transparent";

                  const badgeClass = isSpeaker2
                    ? "text-purple-400 bg-purple-500/10 hover:bg-purple-500/20 border-purple-500/20"
                    : "text-indigo-400 bg-indigo-500/10 hover:bg-indigo-500/20 border-indigo-500/20";

                  return (
                    <div 
                      key={m.id} 
                      id={"msg-partner-" + m.id} 
                      className={`group transition-all duration-500 p-4 rounded-2xl border ${bgClass} ${borderHighlightClass} flex gap-3.5 items-start`}
                    >
                      {/* Slick checkbox */}
                      <div className="pt-1 shrink-0 flex items-center justify-center">
                        <input 
                          type="checkbox" 
                          id={`chk-partner-${m.id}`}
                          aria-label="Select message"
                          checked={selectedIds.includes(m.id)}
                          onChange={() => toggleSelectMessage(m.id)}
                          className="w-4.5 h-4.5 accent-emerald-500 rounded border-white/15 text-emerald-600 focus:ring-emerald-500/50 bg-zinc-950 cursor-pointer transition-all scale-105"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className={`${activeTheme.text} font-medium text-lg lg:text-2xl leading-relaxed`}>
                          {text.split(' ').map((w, i) => (
                            <span key={i} onClick={() => lookup(w.replace(/\W/g, ''), partnerLang)} className="cursor-pointer hover:underline mr-1">{w}</span>
                          ))}
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <button 
                            onClick={() => toggleMessageSpeaker(m.id, m.speaker)}
                            className={`text-[8px] font-black uppercase tracking-wider px-2 py-0.5 rounded border transition-all ${badgeClass}`}
                            title="Click to toggle speaker label"
                          >
                            {isSpeaker2 ? "Speaker 2 (Partner)" : "Speaker 1 (Self)"}
                          </button>
                          <span className="text-[8px] text-zinc-600 font-bold uppercase">
                            {m.userName} • {m.timestamp ? new Date(m.timestamp).toLocaleTimeString() : '...'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
                )}
                <div ref={scrollRefPartner} />
              </div>

              <div className="mt-4 pt-4 border-t border-white/5 flex gap-2 w-full mx-auto items-center shrink-0">
                <input 
                  placeholder={partnerLang === 'auto' ? "Type entry..." : `Type ${LANGUAGES[partnerLang]} entry...`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.target as HTMLInputElement).value.trim() !== '') {
                      handleLogic((e.target as HTMLInputElement).value, partnerLang, 'Speaker 2');
                      (e.target as HTMLInputElement).value = '';
                    }
                  }}
                  className={`flex-1 bg-zinc-900 border border-white/5 text-xs px-4 py-3 rounded-xl focus:ring-1 ${activeTheme.ring} text-zinc-300`}
                />
                <button 
                  onClick={() => setIsRecording(!isRecording)}
                  className={`w-12 h-12 shrink-0 rounded-xl flex items-center justify-center transition-all border border-white/5 ${isRecording ? 'bg-red-500 animate-pulse text-white' : 'bg-white/5 text-zinc-400 hover:bg-white hover:text-black active:scale-90'}`}
                  title="Record audio snippet"
                >
                  {isRecording ? <MicOff size={20} /> : <Mic size={20} />}
                </button>
              </div>
            </div>

            {/* Bottom Zone: My Language */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-black flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <div className="text-[9px] font-black uppercase text-zinc-600 tracking-widest flex items-center gap-2">
                  <Languages size={10} /> <span>My Feed</span>
                </div>
                <select 
                  value={activeLang} 
                  onChange={(e) => setActiveLang(e.target.value as LangCode)}
                  className="bg-zinc-900 border border-white/10 text-xs text-white px-3 py-1 rounded focus:outline-none focus:ring-1 focus:ring-zinc-500"
                >
                  {Object.entries(LANGUAGES).map(([code, name]) => (
                    <option key={code} value={code} disabled={code !== 'auto' && code === partnerLang}>{name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-6 flex-1 flex flex-col">
                {filteredMessages.length === 0 && messages.length > 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center border border-dashed border-white/5 bg-white/[0.01] rounded-2xl max-w-md mx-auto w-full my-auto space-y-3">
                    <span className="p-2.5 bg-white/5 rounded-full text-zinc-500">
                      <Search size={18} className="opacity-60" />
                    </span>
                    <div>
                      <h4 className="text-[11px] font-bold text-zinc-300 uppercase tracking-wider mb-1">No Matching Segments</h4>
                      <p className="text-[9px] text-zinc-500 max-w-xs leading-normal">
                        No segments match your filter query "<span className="text-zinc-400 font-semibold">{feedSearchQuery}</span>". Ensure names, speakers, or language spellings are correct.
                      </p>
                    </div>
                  </div>
                ) : (
                  filteredMessages.map(m => {
                  const text = getRenderText(m, activeLang);
                  if (!text) return null;
                  const isHighlighted = highlightedMessageId === m.id;
                  const isSpeaker2 = m.speaker === "Speaker 2";
                  
                  const bgClass = isSpeaker2 
                    ? "bg-purple-950/10 border-purple-500/10 hover:bg-purple-950/25" 
                    : "bg-indigo-950/10 border-indigo-500/10 hover:bg-indigo-950/25";
                    
                  const borderHighlightClass = isHighlighted 
                    ? "border-white/20 scale-[1.015] shadow-[0_4px_24px_rgba(255,255,255,0.04)] bg-zinc-900/90" 
                    : "border-transparent";

                  const badgeClass = isSpeaker2
                    ? "text-purple-400 bg-purple-500/10 hover:bg-purple-500/20 border-purple-500/20"
                    : "text-indigo-400 bg-indigo-500/10 hover:bg-indigo-500/20 border-indigo-500/20";

                  return (
                    <div 
                      key={m.id} 
                      id={"msg-mine-" + m.id} 
                      className={`group transition-all duration-500 p-4 rounded-2xl border ${bgClass} ${borderHighlightClass} flex gap-3.5 items-start`}
                    >
                      {/* Slick checkbox */}
                      <div className="pt-1 shrink-0 flex items-center justify-center">
                        <input 
                          type="checkbox" 
                          id={`chk-mine-${m.id}`}
                          aria-label="Select message"
                          checked={selectedIds.includes(m.id)}
                          onChange={() => toggleSelectMessage(m.id)}
                          className="w-4.5 h-4.5 accent-emerald-500 rounded border-white/15 text-emerald-600 focus:ring-emerald-500/50 bg-zinc-950 cursor-pointer transition-all scale-105"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="text-zinc-200 font-light text-base lg:text-xl leading-relaxed">
                          {text.split(' ').map((w, i) => (
                            <span key={i} onClick={() => lookup(w.replace(/\W/g, ''), activeLang)} className="cursor-pointer hover:underline mr-1">{w}</span>
                          ))}
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <button 
                            onClick={() => toggleMessageSpeaker(m.id, m.speaker)}
                            className={`text-[8px] font-black uppercase tracking-wider px-2 py-0.5 rounded border transition-all ${badgeClass}`}
                            title="Click to toggle speaker label"
                          >
                            {isSpeaker2 ? "Speaker 2 (Partner)" : "Speaker 1 (Self)"}
                          </button>
                          <span className="text-[8px] text-zinc-600 font-bold uppercase">
                            {m.userName} • {m.timestamp ? new Date(m.timestamp).toLocaleTimeString() : '...'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
                )}
                <div ref={scrollRefMine} />
              </div>

              <div className="mt-4 pt-4 border-t border-white/5 flex gap-2 w-full mx-auto items-center shrink-0">
                <input 
                  placeholder={activeLang === 'auto' ? "Type manual entry..." : `Type ${LANGUAGES[activeLang]} manual entry...`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.target as HTMLInputElement).value.trim() !== '') {
                      handleLogic((e.target as HTMLInputElement).value, activeLang, 'Speaker 1');
                      (e.target as HTMLInputElement).value = '';
                    }
                  }}
                  className={`flex-1 bg-zinc-900 border border-white/5 text-xs px-4 py-3 rounded-xl focus:ring-1 focus:ring-zinc-500 text-zinc-300`}
                />
                <button 
                  onClick={() => setIsRecording(!isRecording)}
                  className={`w-12 h-12 shrink-0 rounded-xl flex items-center justify-center transition-all border border-white/5 ${isRecording ? 'bg-red-500 animate-pulse text-white' : 'bg-white/5 text-zinc-400 hover:bg-white hover:text-black active:scale-90'}`}
                  title="Record audio snippet"
                >
                  {isRecording ? <MicOff size={20} /> : <Mic size={20} />}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Status Overlay */}
        {status !== 'idle' && (
          <div className="absolute bottom-4 left-4 flex items-center gap-2 bg-black/50 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/5 z-40">
            <div className={`w-2 h-2 rounded-full ${status === 'listening' ? 'bg-red-500 animate-pulse' : `${activeTheme.bg} animate-bounce`}`} />
            <span className="text-[9px] font-black uppercase text-zinc-300 tracking-[0.2em]">{status}...</span>
          </div>
        )}

        {/* Bulk Action Panel */}
        <AnimatePresence>
          {selectedIds.length > 0 && (
            <motion.div 
              initial={{ opacity: 0, y: 50, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 50, scale: 0.95 }}
              transition={{ type: "spring", duration: 0.4 }}
              className="absolute bottom-4 right-4 left-4 sm:left-auto sm:right-8 z-50 max-w-lg bg-zinc-950/95 border border-zinc-900 shadow-[0_12px_45px_rgba(0,0,0,0.9)] rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 backdrop-blur-xl"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-5 items-center">
                  <span className="text-[9px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-black uppercase tracking-wide">
                    {selectedIds.length} Selected
                  </span>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={handleSelectAll} 
                    className="text-[9px] text-zinc-500 hover:text-white font-black uppercase tracking-wider underline decoration-zinc-700 hover:decoration-white transition-all"
                  >
                    Select All
                  </button>
                  <span className="text-zinc-800 text-xs font-light">|</span>
                  <button 
                    onClick={handleClearSelection} 
                    className="text-[9px] text-zinc-500 hover:text-white font-black uppercase tracking-wider underline decoration-zinc-700 hover:decoration-white transition-all"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                {/* Copy Summary */}
                <button
                  onClick={copySelectedAsSummary}
                  className="p-2 sm:px-3 sm:py-1.5 bg-white/5 hover:bg-white hover:text-black rounded-lg text-zinc-350 font-black text-[9px] uppercase tracking-wider flex items-center gap-1.5 transition-all border border-white/5 shrink-0 cursor-pointer"
                  title="Copy formatted summary to clipboard"
                >
                  {isCopiedSummary ? (
                    <>
                      <Check size={11} className="text-emerald-400 shrink-0" />
                      <span>Copied Summary</span>
                    </>
                  ) : (
                    <>
                      <FileText size={11} className="shrink-0" />
                      <span>Copy Summary</span>
                    </>
                  )}
                </button>

                {/* Download Group */}
                <div className="flex items-center">
                  <button
                    onClick={downloadSelectedTxt}
                    className="p-2 sm:px-3 sm:py-1.5 bg-zinc-900 border border-white/10 hover:border-white/20 rounded-l-lg text-zinc-300 font-bold text-[9px] uppercase tracking-wider flex items-center gap-1 transition-all shrink-0 cursor-pointer"
                    title="Download Selected as TXT"
                  >
                    <Download size={11} className="shrink-0" />
                    <span>TXT</span>
                  </button>
                  <button
                    onClick={downloadSelectedPdf}
                    className="p-2 sm:px-3 sm:py-1.5 bg-zinc-900 border-y border-r border-white/10 hover:border-white/20 rounded-r-lg text-zinc-300 font-bold text-[9px] uppercase tracking-wider flex items-center gap-1 transition-all shrink-0 cursor-pointer"
                    title="Download Selected as PDF"
                  >
                    <span>PDF</span>
                  </button>
                </div>

                {/* Delete */}
                <button
                  onClick={deleteSelectedMessages}
                  className="p-2 sm:px-3 sm:py-1.5 bg-red-950/30 hover:bg-red-900 text-red-400 hover:text-white border border-red-900/40 rounded-lg font-bold text-[9px] uppercase tracking-wider flex items-center gap-1.5 transition-all shrink-0 cursor-pointer"
                  title="Permanently Delete Selected"
                >
                  <Trash2 size={11} className="shrink-0" />
                  <span>Delete</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>

      {/* Dictionary Drawer */}
      <AnimatePresence>
        {selectedWord && (
          <motion.div 
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
            className="fixed inset-0 z-[100] flex flex-col justify-end pointer-events-none"
          >
            <div className="bg-[#111] border-t border-white/10 rounded-t-[2.5rem] p-8 pb-12 shadow-[0_-20px_50px_rgba(0,0,0,0.5)] pointer-events-auto max-w-2xl mx-auto w-full">
              <div className="flex justify-between items-center mb-6">
                <div className={`flex items-center gap-2 ${activeTheme.text} font-black text-[10px] uppercase`}>
                  <BookOpen size={14} /> <span>{activePersona.name.split('·')[0].trim()}'s Lexicon Overview</span>
                </div>
                <button onClick={() => setSelectedWord(null)} className="p-2 text-zinc-500 hover:text-white"><X size={24} /></button>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-white/5">
                <div>
                  <h2 className="text-4xl font-serif italic mb-1">{selectedWord.word}</h2>
                  <div className={`${activeTheme.text} text-xs font-black uppercase tracking-widest`}>{selectedWord.translation}</div>
                </div>
                
                <button
                  onClick={() => {
                    const isAlreadyFlashcard = flashcards.some(f => f.word.toLowerCase() === selectedWord.word.toLowerCase());
                    if (isAlreadyFlashcard) {
                      setFlashcards(prev => prev.filter(f => f.word.toLowerCase() !== selectedWord.word.toLowerCase()));
                    } else {
                      setFlashcards(prev => [...prev, selectedWord]);
                    }
                  }}
                  className={`px-4 py-2.5 text-[9px] font-black uppercase tracking-wider rounded-xl transition-all border flex items-center justify-center gap-2 shrink-0 cursor-pointer ${
                    flashcards.some(f => f.word.toLowerCase() === selectedWord.word.toLowerCase())
                      ? 'bg-emerald-400/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/25'
                      : 'bg-white/5 text-zinc-300 border-white/5 hover:bg-white hover:text-black hover:border-white'
                  }`}
                >
                  {flashcards.some(f => f.word.toLowerCase() === selectedWord.word.toLowerCase()) ? (
                    <>
                      <Check size={11} className="text-emerald-400" />
                      <span>Saved to Flashcards</span>
                    </>
                  ) : (
                    <>
                      <GraduationCap size={11} />
                      <span>Export to Flashcards</span>
                    </>
                  )}
                </button>
              </div>
              <p className={`text-zinc-400 text-lg font-light leading-relaxed italic mb-8 border-l ${activeTheme.border} pl-6`}>
                {selectedWord.definition || `${activePersona.name.split('·')[0].trim()} is checking the archives...`}
              </p>
              {selectedWord.examples?.length > 0 && (
                <div className="space-y-4">
                  <h4 className="text-[9px] uppercase font-black text-zinc-600 tracking-widest">Contextual Application</h4>
                  {selectedWord.examples.map((ex, i) => (
                    <div key={i} className="text-xs text-zinc-500 bg-white/5 p-4 rounded-xl border border-white/5">{ex}</div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Psychological Evaluation Modal */}
      <AnimatePresence>
        {isAnalysisModalOpen && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-8 bg-black/80 backdrop-blur-md"
          >
            <div className="bg-[#111] border border-white/10 rounded-[2rem] w-full max-w-3xl max-h-[85vh] flex flex-col shadow-2xl relative overflow-hidden">
              <div className="p-6 border-b border-white/10 flex justify-between items-center bg-[#0a0a0a] shrink-0">
                <div className={`flex items-center gap-3 ${activeTheme.text}`}>
                  <Brain size={20} />
                  <h2 className="text-sm font-black uppercase tracking-widest">Psychological Profile</h2>
                </div>
                <button onClick={() => setIsAnalysisModalOpen(false)} className="p-2 text-zinc-500 hover:text-white"><X size={20} /></button>
              </div>
              <div className="p-6 sm:p-10 overflow-y-auto flex-1">
                {analysisLoading ? (
                  <div className="flex flex-col items-center justify-center h-full text-zinc-500 animate-pulse space-y-4">
                    <Brain size={48} className={`mb-4 opacity-50 ${activeTheme.text}`} />
                    <div className="text-xs font-mono uppercase tracking-widest">Generating Profile...</div>
                  </div>
                ) : psychAnalysis ? (
                  <div className="prose prose-invert prose-sm sm:prose-base max-w-none text-zinc-300 font-light prose-headings:font-bold prose-headings:font-serif prose-headings:italic prose-a:text-sky-400">
                    <ReactMarkdown>{psychAnalysis}</ReactMarkdown>
                  </div>
                ) : null}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Document Translation Modal */}
      <AnimatePresence>
        {isDocModalOpen && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-8 bg-black/80 backdrop-blur-md"
          >
            <div className="bg-[#111] border border-white/10 rounded-[2rem] w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl relative overflow-hidden">
              <div className="p-6 border-b border-white/10 flex justify-between items-center bg-[#0a0a0a] shrink-0">
                <div className={`flex items-center gap-3 ${activeTheme.text}`}>
                  <FileText size={20} />
                  <h2 className="text-sm font-black uppercase tracking-widest">Document Translation</h2>
                </div>
                <button onClick={() => setIsDocModalOpen(false)} className="p-2 text-zinc-500 hover:text-white"><X size={20} /></button>
              </div>
              
              <div className="flex-1 flex flex-col lg:flex-row min-h-0">
                {/* Source Document Side */}
                <div className="flex-1 p-6 flex flex-col border-b lg:border-b-0 lg:border-r border-white/5 space-y-4">
                  <div className="flex justify-between items-center text-zinc-400 text-[10px] font-black uppercase tracking-widest">
                    <span>Source Document</span>
                    <label className="cursor-pointer bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded-lg transition-colors border border-white/5">
                      Upload .txt
                      <input 
                        type="file" 
                        accept=".txt,.md" 
                        className="hidden" 
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onload = (e) => setDocText(e.target?.result as string);
                            reader.readAsText(file);
                          }
                        }}
                      />
                    </label>
                  </div>
                  <textarea 
                    value={docText}
                    onChange={(e) => setDocText(e.target.value)}
                    placeholder="Paste your document here or upload a file..."
                    className="flex-1 w-full bg-[#0d0d0d] border border-white/5 rounded-xl p-4 text-sm text-zinc-200 focus:outline-none focus:border-zinc-500 resize-none font-light leading-relaxed"
                  />
                  <div className="flex items-center gap-4">
                    <select 
                      value={docTargetLang} 
                      onChange={(e) => setDocTargetLang(e.target.value as LangCode)}
                      className="bg-zinc-900 border border-white/10 text-xs text-white px-4 py-3 rounded-xl focus:outline-none focus:ring-1 focus:ring-zinc-500 flex-1"
                    >
                      {Object.entries(LANGUAGES).map(([code, name]) => (
                        <option key={code} value={code}>Translate to {name}</option>
                      ))}
                    </select>
                    <button 
                      onClick={translateDoc} 
                      disabled={docTranslating || !docText}
                      className={`px-8 py-3 rounded-xl font-black text-xs uppercase tracking-widest transition-colors ${!docText ? 'bg-zinc-800 text-zinc-600' : 'bg-white text-black hover:bg-zinc-200'}`}
                    >
                      {docTranslating ? "Translating..." : "Translate"}
                    </button>
                  </div>
                </div>

                {/* Translation Result Side */}
                <div className="flex-1 p-6 flex flex-col bg-[#050505] space-y-4">
                  <div className="flex justify-between items-center text-zinc-400 text-[10px] font-black uppercase tracking-widest h-8">
                    <span>Translated output</span>
                    {docTranslation && (
                      <button 
                        onClick={() => playVoice(docTranslation, docTargetLang)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 transition-colors ${activeTheme.text} border border-white/5`}
                      >
                        <Play size={12} /> Play Audio
                      </button>
                    )}
                  </div>
                  <div className="flex-1 overflow-y-auto bg-[#0d0d0d] border border-white/5 rounded-xl p-6 text-sm text-zinc-200 font-light leading-relaxed whitespace-pre-wrap">
                    {docTranslating ? (
                      <div className="flex items-center justify-center h-full text-zinc-500 animate-pulse">
                        Translating document...
                      </div>
                    ) : docTranslation ? (
                      docTranslation
                    ) : (
                      <span className="text-zinc-600 italic">Translation will appear here...</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Session Export Downloader Modal */}
      <AnimatePresence>
        {isDownloadModalOpen && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          >
            <div className="bg-[#111] border border-white/10 rounded-[2rem] w-full max-w-lg shadow-2xl relative overflow-hidden flex flex-col">
              {/* Header */}
              <div className="p-6 border-b border-white/10 flex justify-between items-center bg-[#0a0a0a] shrink-0">
                <div className={`flex items-center gap-3 ${activeTheme.text}`}>
                  <Download size={20} />
                  <h2 className="text-sm font-black uppercase tracking-widest">Archive Conversation</h2>
                </div>
                <button 
                  onClick={() => setIsDownloadModalOpen(false)} 
                  className="p-2 text-zinc-500 hover:text-white transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Body */}
              <div className="p-6 sm:p-8 space-y-6">
                <div className="p-4 bg-white/5 rounded-xl border border-white/5 text-xs text-zinc-400 space-y-2">
                  <div className="flex justify-between">
                    <span className="font-medium text-zinc-500">SESSION TARGET:</span>
                    <span className="text-zinc-200 font-bold font-mono">{sessionId ? sessionId.substring(0, 12) : "N/A"}...</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-medium text-zinc-500">EXPERT INTELLECT:</span>
                    <span className="text-zinc-200 font-bold">{activePersona.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-medium text-zinc-500">TRANSCRIPTION FEED:</span>
                    <span className="text-zinc-200 font-bold">{messages.length} log entry(s)</span>
                  </div>
                </div>

                <div className="text-xs text-zinc-400 font-light leading-relaxed">
                  Choose the document representation you want to download. All transcripts include timestamped entries, speaker details, and the full multi-language translation pipeline.
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Option TXT */}
                  <div className="border border-white/5 hover:border-white/10 bg-zinc-900/50 hover:bg-zinc-900 rounded-2xl p-5 flex flex-col justify-between transition-all group">
                    <div>
                      <div className="w-9 h-9 rounded-lg bg-zinc-800 flex items-center justify-center text-zinc-300 mb-4 group-hover:bg-white/5 transition-colors">
                        <FileText size={18} />
                      </div>
                      <h3 className="text-xs font-bold text-zinc-100 uppercase tracking-wider mb-1">Plain Text Document</h3>
                      <p className="text-[10px] text-zinc-500 leading-normal mb-6">Minimal, lightning fast, highly readable file compatible with any editor.</p>
                    </div>
                    <button 
                      onClick={() => {
                        downloadTxtTranscript(sessionDetails, messages, activePersona.name, LANGUAGES);
                        setIsDownloadModalOpen(false);
                      }}
                      className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white text-zinc-300 hover:text-black font-extrabold text-[10px] uppercase tracking-widest transition-all text-center border border-white/5"
                    >
                      Download .TXT
                    </button>
                  </div>

                  {/* Option PDF */}
                  <div className="border border-white/5 hover:border-white/10 bg-zinc-900/50 hover:bg-zinc-900 rounded-2xl p-5 flex flex-col justify-between transition-all group">
                    <div>
                      <div className="w-9 h-9 rounded-lg bg-zinc-800 flex items-center justify-center text-zinc-300 mb-4 group-hover:bg-white/5 transition-colors">
                        <Download size={18} />
                      </div>
                      <h3 className="text-xs font-bold text-zinc-100 uppercase tracking-wider mb-1">Vector PDF Document</h3>
                      <p className="text-[10px] text-zinc-500 leading-normal mb-6">Editorial-ready layout with font packages protecting Russian Cyrillics.</p>
                    </div>
                    <button 
                      onClick={() => {
                        downloadPdfTranscript(sessionDetails, messages, activePersona.name, LANGUAGES);
                        setIsDownloadModalOpen(false);
                      }}
                      className="w-full py-2.5 rounded-xl bg-white text-black hover:bg-zinc-200 font-extrabold text-[10px] uppercase tracking-widest transition-all text-center"
                    >
                      Download .PDF
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dictionary Flashcards Study Modal */}
      <AnimatePresence>
        {isFlashcardsModalOpen && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          >
            <div className="bg-[#111] border border-white/10 rounded-[2rem] w-full max-w-lg shadow-2xl relative overflow-hidden flex flex-col max-h-[90vh]">
              {/* Header */}
              <div className="p-6 border-b border-white/10 flex justify-between items-center bg-[#0a0a0a] shrink-0">
                <div className={`flex items-center gap-3 ${activeTheme.text}`}>
                  <GraduationCap size={20} />
                  <h2 className="text-sm font-black uppercase tracking-widest">Medical Study Deck</h2>
                </div>
                <button 
                  onClick={() => setIsFlashcardsModalOpen(false)} 
                  className="p-2 text-zinc-500 hover:text-white transition-colors cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Body */}
              <div className="p-6 sm:p-8 flex-1 overflow-y-auto flex flex-col justify-between">
                {flashcards.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/5 flex items-center justify-center text-zinc-500">
                      <GraduationCap size={32} />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-zinc-200 uppercase tracking-wider mb-1">Your Deck is Empty</h3>
                      <p className="text-[10px] text-zinc-500 max-w-xs mx-auto leading-normal">
                        Select words from the translation feed or look up words in the dictionary, then click <strong className="text-emerald-400">"Export to Flashcards"</strong> to build your custom medical glossary.
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      {/* Progress Bar */}
                      <div className="w-full bg-zinc-900 h-1 rounded-full overflow-hidden mb-6">
                        <div 
                          className="bg-emerald-500 h-full transition-all duration-350"
                          style={{ width: `${((activeCardIndex + 1) / flashcards.length) * 100}%` }}
                        />
                      </div>

                      <div className="flex justify-between items-center text-[10px] text-zinc-400 uppercase font-black tracking-wider mb-4">
                        <span>Study Mode</span>
                        <span className="text-zinc-500">{activeCardIndex + 1} of {flashcards.length} cards</span>
                      </div>

                      {/* Interactive Flashcard Container */}
                      <div className="flex-1 flex flex-col justify-center min-h-[260px]">
                        <motion.div
                          onClick={() => setIsFlipped(!isFlipped)}
                          animate={{ rotateY: isFlipped ? 180 : 0 }}
                          transition={{ type: "spring", stiffness: 150, damping: 20 }}
                          style={{ transformStyle: 'preserve-3d' }}
                          className="relative w-full min-h-[220px] bg-zinc-900 border border-white/5 hover:border-white/10 rounded-2xl cursor-pointer shadow-[0_15px_35px_rgba(0,0,0,0.5)] flex items-center justify-center p-6 text-center"
                        >
                          {/* Front Side */}
                          <div 
                            style={{ backfaceVisibility: 'hidden' }}
                            className={`absolute inset-0 flex flex-col justify-between p-6 ${isFlipped ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
                          >
                            <div className="text-[9px] text-zinc-650 font-extrabold uppercase tracking-wider text-left">Term / Word</div>
                            <div className="self-center my-auto py-4">
                              <h3 className="text-2xl sm:text-3xl font-serif italic text-white tracking-tight leading-normal">
                                {flashcards[activeCardIndex]?.word}
                              </h3>
                            </div>
                            <div className="flex items-center justify-center gap-1 text-[9px] text-zinc-500 font-extrabold uppercase tracking-widest">
                              <RotateCw size={10} className="animate-spin-slow text-emerald-500" />
                              <span>Click to flip</span>
                            </div>
                          </div>

                          {/* Back Side */}
                          <div 
                            style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                            className={`absolute inset-0 flex flex-col justify-between p-6 overflow-y-auto text-left ${isFlipped ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
                          >
                            <div>
                              <div className="text-[9px] text-zinc-550 font-extrabold uppercase tracking-widest mb-1">Translation & Meaning</div>
                              <h4 className="text-xl font-serif text-white italic mb-0.5">
                                {flashcards[activeCardIndex]?.word}
                              </h4>
                              <div className={`text-[10px] font-black uppercase ${activeTheme.text} tracking-wider mb-3`}>
                                {flashcards[activeCardIndex]?.translation}
                              </div>
                              
                              <hr className="border-white/5 my-2" />
                              
                              <p className="text-xs text-zinc-400 font-light leading-relaxed mb-4 italic">
                                {flashcards[activeCardIndex]?.definition}
                              </p>

                              {flashcards[activeCardIndex]?.examples?.length > 0 && (
                                <div className="space-y-1">
                                  <span className="text-[8px] font-extrabold text-zinc-550 uppercase tracking-widest">Typical Usage</span>
                                  <div className="text-[10px] text-zinc-400 bg-black/40 border border-white/5 rounded-lg p-2.5">
                                    {flashcards[activeCardIndex].examples[0]}
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="mt-4 pt-2 border-t border-white/5 flex justify-center gap-1.5 text-[8px] text-zinc-550 font-black uppercase tracking-widest self-center shrink-0">
                              <RotateCw size={9} />
                              <span>Click to flip front</span>
                            </div>
                          </div>
                        </motion.div>
                      </div>
                    </div>

                    {/* Navigation Actions */}
                    <div className="flex items-center justify-between mt-8 pt-4 border-t border-white/5 shrink-0">
                      <div className="flex gap-2">
                        {/* Shuffle Button */}
                        <button
                          onClick={() => {
                            const shuffled = [...flashcards].sort(() => Math.random() - 0.5);
                            setFlashcards(shuffled);
                            setActiveCardIndex(0);
                            setIsFlipped(false);
                          }}
                          className="p-2 bg-white/5 hover:bg-white/10 rounded-xl text-zinc-400 hover:text-white transition-all border border-white/5 cursor-pointer"
                          title="Shuffle study sequence"
                        >
                          <Shuffle size={14} />
                        </button>

                        {/* Remove Button */}
                        <button
                          onClick={() => {
                            const targetWord = flashcards[activeCardIndex].word;
                            setFlashcards(prev => prev.filter(f => f.word !== targetWord));
                            if (activeCardIndex >= flashcards.length - 1 && activeCardIndex > 0) {
                              setActiveCardIndex(prev => prev - 1);
                            } else {
                              setActiveCardIndex(0);
                            }
                            setIsFlipped(false);
                          }}
                          className="px-3 py-1 bg-red-950/20 text-red-400 hover:bg-red-900 hover:text-white border border-red-900/10 hover:border-red-900/30 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
                          title="Remove from Study Deck"
                        >
                          <Trash2 size={11} />
                          <span>Remove</span>
                        </button>
                      </div>

                      <div className="flex gap-2">
                        <button
                          disabled={activeCardIndex === 0}
                          onClick={() => {
                            setIsFlipped(false);
                            setTimeout(() => setActiveCardIndex(prev => prev - 1), 150);
                          }}
                          className="px-3 py-1.5 rounded-xl border border-white/5 bg-white/5 hover:bg-white hover:text-black hover:border-white transition-all text-[9.5px] font-black uppercase tracking-wider flex items-center gap-1 disabled:opacity-35 disabled:hover:bg-white/5 disabled:hover:text-zinc-400 disabled:hover:border-white/5 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <ChevronLeft size={12} />
                          <span>Prev</span>
                        </button>

                        <button
                          disabled={activeCardIndex === flashcards.length - 1}
                          onClick={() => {
                            setIsFlipped(false);
                            setTimeout(() => setActiveCardIndex(prev => prev + 1), 150);
                          }}
                          className="px-3 py-1.5 rounded-xl border border-white/5 bg-white/5 hover:bg-white hover:text-black hover:border-white transition-all text-[9.5px] font-black uppercase tracking-wider flex items-center gap-1 disabled:opacity-35 disabled:hover:bg-white/5 disabled:hover:text-zinc-400 disabled:hover:border-white/5 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <span>Next</span>
                          <ChevronRight size={12} />
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
