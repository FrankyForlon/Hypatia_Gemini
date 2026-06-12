import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import { requireAuth, AuthRequest } from "./src/middleware/auth.ts";
import { getOrCreateUser } from "./src/db/users.ts";
import { db } from "./src/db/index.ts";
import { sessions, messages } from "./src/db/schema.ts";
import { eq, asc, desc, inArray } from "drizzle-orm";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Process large bodies for audio chunking
  app.use(express.json({ limit: "50mb" }));

  // Initialize Gemini
  let ai: GoogleGenAI | null = null;
  const getAI = () => {
    if (!ai) {
      if (!process.env.GEMINI_API_KEY) {
        throw new Error("GEMINI_API_KEY is not set.");
      }
      ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    }
    return ai;
  }

  // API Route: User Sync
  app.post("/api/auth/sync", requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await getOrCreateUser(
        req.user!.uid,
        req.user!.email || "",
        req.user!.name || "Guest"
      );
      res.json({ success: true, user });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: String(err) });
    }
  });

  // API Route: List all sessions for current user
  app.get("/api/sessions", requireAuth, async (req: AuthRequest, res) => {
    try {
      const userSessions = await db.select()
        .from(sessions)
        .where(eq(sessions.createdBy, req.user!.uid))
        .orderBy(desc(sessions.createdAt));
      res.json(userSessions);
    } catch (err) {
      console.error("List sessions error", err);
      res.status(500).json({ error: String(err) });
    }
  });

  // API Route: Create Session
  app.post("/api/sessions", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { id, name, context, targetLang, personaId } = req.body;
      await db.insert(sessions).values({
        id,
        name,
        context: context || "Medical Engineering",
        targetLang: targetLang || "es",
        personaId: personaId || "carolina",
        createdBy: req.user!.uid,
      });
      res.json({ success: true, id, context, targetLang, personaId });
    } catch (err) {
      console.error("Create session error", err);
      res.status(500).json({ error: String(err) });
    }
  });

  // API Route: Get Session details
  app.get("/api/sessions/:sessionId", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { sessionId } = req.params;
      const session = await db.select()
        .from(sessions)
        .where(eq(sessions.id, sessionId))
        .limit(1);
      if (!session.length) {
        return res.status(404).json({ error: "Session not found" });
      }
      res.json(session[0]);
    } catch (err) {
      console.error("Get session error", err);
      res.status(500).json({ error: String(err) });
    }
  });

  // API Route: Delete Session
  app.delete("/api/sessions/:sessionId", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { sessionId } = req.params;
      // First delete associated messages to satisfy key constraints
      await db.delete(messages).where(eq(messages.sessionId, sessionId));
      // Delete the session record
      await db.delete(sessions).where(eq(sessions.id, sessionId));
      res.json({ success: true });
    } catch (err) {
      console.error("Delete session error", err);
      res.status(500).json({ error: String(err) });
    }
  });

  // API Route: Analyze Conversation (Psych Eval)
  app.post("/api/sessions/:sessionId/analyze", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { sessionId } = req.params;
      const sessionMessages = await db.select()
        .from(messages)
        .where(eq(messages.sessionId, sessionId))
        .orderBy(asc(messages.timestamp));
        
      if (sessionMessages.length === 0) {
        return res.json({ analysis: "No conversation history to analyze." });
      }

      const transcript = sessionMessages.map(m => {
        const textStr = m[m.sourceLang as keyof typeof m];
        const text = typeof textStr === 'string' ? textStr : (m.en || "");
        return `[${new Date(m.timestamp as Date).toLocaleTimeString()}] ${m.userName} (${m.sourceLang}): ${text}`
      }).join('\n');

      const genAI = getAI();
      const prompt = `You are a world-class psychological profiler and linguist. Analyze the following conversation transcript. 
Provide a comprehensive psychological and personality evaluation of the speakers involved based on their communication style, word choice, tone, and interaction dynamics.
Format it clearly in Markdown.

Transcript:
${transcript}`;

      const generateResponse = await genAI.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: prompt
      });

      res.json({ analysis: generateResponse.text });
    } catch (err) {
      console.error("Analysis error", err);
      res.status(500).json({ error: String(err) });
    }
  });

  // API Route: Get Messages for Session (Polling)
  app.get("/api/sessions/:sessionId/messages", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { sessionId } = req.params;
      const msgs = await db.select()
        .from(messages)
        .where(eq(messages.sessionId, sessionId))
        .orderBy(asc(messages.timestamp));
      res.json(msgs);
    } catch (err) {
      console.error("Get messages error", err);
      res.status(500).json({ error: String(err) });
    }
  });

  // API Route: Add Message
  app.post("/api/messages", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { sessionId, en, ru, es, fr, pt, zh, de, ar, sv, sourceLang, userName, speaker } = req.body;
      const result = await db.insert(messages).values({
        sessionId,
        en,
        ru,
        es,
        fr,
        pt,
        zh,
        de,
        ar,
        sv,
        sourceLang,
        userId: req.user!.uid,
        userName: userName || req.user!.name || "Guest",
        speaker: speaker || "Speaker 1"
      }).returning();
      res.json(result[0]);
    } catch (err) {
      console.error("Add message error", err);
      res.status(500).json({ error: String(err) });
    }
  });

  // API Route: Update Message speaker label
  app.put("/api/messages/:id", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { id } = req.params;
      const { speaker } = req.body;
      const result = await db.update(messages)
        .set({ speaker })
        .where(eq(messages.id, parseInt(id)))
        .returning();
      if (result.length === 0) {
        return res.status(404).json({ error: "Message not found" });
      }
      res.json(result[0]);
    } catch (err) {
      console.error("Update message error", err);
      res.status(500).json({ error: String(err) });
    }
  });

  // API Route: Bulk Delete Messages
  app.post("/api/messages/bulk-delete", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { ids } = req.body; // array of numeric message ids
      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ error: "Missing or invalid ids" });
      }
      const parsedIds = ids.map(id => parseInt(id)).filter(id => !isNaN(id));
      if (parsedIds.length === 0) {
        return res.status(400).json({ error: "No valid numeric ids specified" });
      }
      await db.delete(messages).where(inArray(messages.id, parsedIds));
      res.json({ success: true, deletedCount: parsedIds.length });
    } catch (err) {
      console.error("Bulk delete error", err);
      res.status(500).json({ error: String(err) });
    }
  });

  // API Route: Transcribe (Audio -> Text)
  app.post("/api/transcribe", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { base64Audio, activeLang, sttModel, context } = req.body;
      if (!base64Audio) return res.status(400).json({ error: "Missing audio" });

      const languageMap: Record<string, string> = { 
        en: "English", 
        ru: "Russian", 
        es: "Spanish",
        fr: "French",
        pt: "Portuguese",
        zh: "Chinese",
        de: "German",
        ar: "Arabic",
        sv: "Swedish"
      };
      
      const actualContext = context || "Medical Engineering";
      const genAI = getAI();

      let promptText = "";
      let responseMimeType: string | undefined = "application/json";

      if (activeLang === "auto") {
        promptText = `You are an expert transcriber, multilingual linguist, and audio examiner.
Listen to the audio carefully. Perform transcription and speaker diarization.
Determine which speaker is talking in this audio chunk. Choose exactly one of these speaker labels: "Speaker 1" (typically the primary consultant user who initiates) or "Speaker 2" (typically the translation partner replying in a non-English language).
Transcribe the speech verbatim in the detected language (choose exactly one code: en, ru, es, fr, pt, zh, de, ar, sv). Context: ${actualContext}.
If the audio contains silence or is unintelligible, set text to "[SILENCE]".

Return valid JSON in this exact format:
{
  "text": "<transcribed text or [SILENCE]>",
  "detectedLang": "<detected language code, e.g. en, ru, es, fr, pt, zh, de, ar, sv>",
  "detectedSpeaker": "<'Speaker 1' or 'Speaker 2'>"
}`;
      } else {
        const language = languageMap[activeLang] || "English";
        promptText = `You are an expert transcriber, translator companion, and audio examiner.
Listen to the audio carefully. Perform transcription in ${language} and speaker diarization.
Determine which speaker is talking. Choose exactly one of these speaker labels: "Speaker 1" (the user/initiator) or "Speaker 2" (the translation partner or non-English responder).
Transcribe the speech verbatim inside ${language}. Context: ${actualContext}.
If the audio contains silence, set text to "[SILENCE]".

Return valid JSON in this exact format:
{
  "text": "<transcribed text or [SILENCE]>",
  "detectedSpeaker": "<'Speaker 1' or 'Speaker 2'>"
}`;
      }

      const result = await genAI.models.generateContent({
        model: sttModel || "gemini-3-flash-preview",
        contents: {
          parts: [
            { text: promptText },
            { inlineData: { mimeType: "audio/webm", data: base64Audio } }
          ]
        },
        config: responseMimeType ? { responseMimeType } : undefined
      });

      let text = "";
      let detectedLang = activeLang;
      let detectedSpeaker = "Speaker 1";

      try {
        const parsed = JSON.parse(result.text || "{}");
        text = parsed.text?.trim() || "";
        detectedSpeaker = parsed.detectedSpeaker || "Speaker 1";
        
        if (activeLang === "auto") {
          detectedLang = parsed.detectedLang?.toLowerCase() || "en";
          const validLangs = ["en", "ru", "es", "fr", "pt", "zh", "de", "ar", "sv"];
          if (!validLangs.includes(detectedLang)) {
            detectedLang = "en";
          }
        }
      } catch (e) {
        console.error("Failed to parse transcription response JSON", e);
        // Fallback simple parsing
        text = result.text?.trim() || "";
        detectedLang = activeLang === "auto" ? "en" : activeLang;
        detectedSpeaker = "Speaker 1";
      }

      res.json({ text, detectedLang, detectedSpeaker });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  const personas: Record<string, string> = {
    es: "Carolina, a savvy, smart, and upbeat interpreter who holds a PhD in linguistics and translation studies and teaches translation at Columbia University. You are highly knowledgeable in Latin American and Spanish culture.",
    fr: "Camille, an elegant and precise linguistics professor from Sorbonne University, specializing in European and African francophone medical translation.",
    pt: "Tiago, a warm and brilliant medical linguistics expert from the University of São Paulo, well-versed in both Brazilian and European Portuguese clinical contexts.",
    zh: "Dr. Wei, a meticulous and highly respected medical translation expert from Peking University, known for precise and culturally nuanced Chinese clinical terminology.",
    de: "Klaus, a rigorous and detail-oriented medical linguistics professor from Heidelberg University, ensuring absolute precision in German clinical translations.",
    ar: "Fatima, an articulate and deeply knowledgeable medical interpreter from Cairo University, expert in translating complex bioengineering terms into Arabic.",
    ru: "Dr. Ivan, a seasoned medical linguist from Moscow State University, bringing clarity to complex Russian clinical dialogue.",
    en: "Dr. Evelyn, a sharp and experienced medical English linguistics expert."
  };

  // API Route: Translate / Interpret (Persona-based)
  app.post("/api/translate", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { text, sourceLang, targetLang, translateModel, context, personaPrompt } = req.body;
      const genAI = getAI();

      const sourcePersona = personas[sourceLang] || personas["en"];
      const targetPersona = personaPrompt || personas[targetLang] || personas["en"];
      const actualContext = context || "Medical Engineering / Research";

      const prompt = `Act as a collaboration between two expert linguists: ${sourcePersona} (handling the source language) and ${targetPersona} (handling the target language).
      
      You are interpreting in a session with the following context: "${actualContext}".
      Please accurately translate the following input precisely for this context.
      STRICT: Maintain logical polarity and accuracy, but add a touch of the target persona's brilliant clarity in the translated output if you need to resolve ambiguity.
      
      Input (${sourceLang}): "${text}"
      Target Language: ${targetLang}
      
      Return valid JSON in this exact format:
      {
        "originalCleaned": "<cleaned up original text>",
        "translated": "<the precise translation in ${targetLang}>"
      }`;

      const result = await genAI.models.generateContent({
        model: translateModel || "gemini-3.1-pro-preview",
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(result.text || "{}"));
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // API Route: Translate Document
  app.post("/api/translate-document", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { text, targetLang, personaPrompt, context } = req.body;
      const genAI = getAI();

      const targetPersona = personaPrompt || personas[targetLang] || personas["en"];
      const actualContext = context || "General";

      const prompt = `You are ${targetPersona}.
Translate the following document into ${targetLang}. 
Context: ${actualContext}.
Maintain the original structure and formatting (keep paragraphs, headings, etc).
Ensure the tone aligns with your persona expertise.

Document:
${text}`;

      const generateResponse = await genAI.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: prompt
      });

      res.json({ translation: generateResponse.text });
    } catch (err) {
      console.error("Document translation error", err);
      res.status(500).json({ error: String(err) });
    }
  });

  // API Route: Dictionary lookup
  app.post("/api/dictionary", requireAuth, async (req: AuthRequest, res) => {
    try {
      const { word, targetLang, translateModel, context, personaPrompt } = req.body;
      const genAI = getAI();
      
      const targetPersona = personaPrompt || personas[targetLang] || personas["en"];
      const actualContext = context || "Medical Engineering / Research";

      const prompt = `Act as ${targetPersona}
      Provide a dictionary entry for the term "${word}". Context: ${actualContext}.
      Return valid JSON matching: { "word": "<word>", "translation": "<translation based on your expertise>", "definition": "<clear definition>", "examples": ["<example 1>", "<example 2>"] }`;

      const result = await genAI.models.generateContent({
        model: translateModel || "gemini-3.1-pro-preview",
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(result.text || "{}"));
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Note: Node's native module paths differ slightly, but process.cwd() is stable
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    // Express v4 approach for SPA
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
