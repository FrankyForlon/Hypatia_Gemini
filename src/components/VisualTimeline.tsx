import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Clock, Brain, AlertTriangle, Filter, Sparkles, Activity,
  ChevronRight, Info, Eye, EyeOff
} from 'lucide-react';
import { Message } from '../App';

interface VisualTimelineProps {
  messages: Message[];
  onJump: (msgId: string) => void;
  theme: {
    text: string;
    bg: string;
    ring: string;
    selection: string;
    border: string;
  };
}

interface IntensityMoment {
  messageId: string;
  userName: string;
  timestampStr: string;
  timestampVal: number;
  type: 'pause' | 'jargon' | 'urgency';
  label: string;
  preview: string;
  details: string;
  color: string;
  icon: any;
}

export default function VisualTimeline({ messages, onJump, theme }: VisualTimelineProps) {
  const [activeFilters, setActiveFilters] = useState<Record<string, boolean>>({
    pause: true,
    jargon: true,
    urgency: true,
  });
  
  const [hoveredMomentId, setHoveredMomentId] = useState<string | null>(null);
  const [isTimelineCollapsed, setIsTimelineCollapsed] = useState(false);

  // Compute stats and high-intensity moments
  const { moments, stats, firstTime, lastTime, durationMs } = useMemo(() => {
    let computedMoments: IntensityMoment[] = [];
    let jargonCount = 0;
    let pauseCount = 0;
    let urgencyCount = 0;
    let totalPauseDuration = 0;

    if (messages.length === 0) {
      return {
        moments: [],
        stats: { jargonCount: 0, pauseCount: 0, urgencyCount: 0, totalPauseDuration: 0 },
        firstTime: 0,
        lastTime: 0,
        durationMs: 0
      };
    }

    // Sort messages chronologically by timestamp
    const sorted = [...messages].sort((a, b) => {
      const tA = a.timestamp ? new Date(a.timestamp).getTime() : 0;
      const tB = b.timestamp ? new Date(b.timestamp).getTime() : 0;
      return tA - tB;
    });

    const firstMsgTime = sorted[0].timestamp ? new Date(sorted[0].timestamp).getTime() : 0;
    const lastMsgTime = sorted[sorted.length - 1].timestamp ? new Date(sorted[sorted.length - 1].timestamp).getTime() : 0;
    const sessionDuration = lastMsgTime - firstMsgTime;

    const technicalTerms = [
      "myocardial", "infarction", "vascular", "cardio", "neuro", "renal", "pathogen", 
      "clinical", "engineering", "thermodynamics", "electro", "linguistic", "cognitive", 
      "psychological", "synthesis", "anomalies", "hegemony", "diagnosis", "prosthetic", 
      "protocol", "quantum", "cellular", "enzymes", "metabolic", "pharmacology", 
      "respiratory", "cerebral", "gastrointestinal", "toxicology", "bioinformatics",
      "interpreter", "dialysis", "biomedical", "hemodialysis", "hypertension", "systolic",
      "diastolic", "ventricle", "transcribe", "translation", "persona", "linguistics"
    ];

    sorted.forEach((m, idx) => {
      const tCurr = m.timestamp ? new Date(m.timestamp).getTime() : 0;
      if (!tCurr) return;

      const tStr = new Date(tCurr).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      // 1. Detect Long Pauses
      if (idx > 0) {
        const tPrev = sorted[idx - 1].timestamp ? new Date(sorted[idx - 1].timestamp).getTime() : 0;
        if (tPrev) {
          const diffSec = Math.round((tCurr - tPrev) / 1000);
          if (diffSec >= 15) {
            pauseCount++;
            totalPauseDuration += diffSec;
            computedMoments.push({
              messageId: m.id,
              userName: m.userName,
              timestampStr: tStr,
              timestampVal: tCurr,
              type: 'pause',
              label: `Long Pause (${diffSec}s)`,
              preview: `Notable silence before ${m.userName} started speaking.`,
              details: `Silence elapsed: ${diffSec} seconds. Could indicate transition or hesitation.`,
              color: 'text-amber-500 bg-amber-500/10 border-amber-500/20 hover:bg-amber-500/20',
              icon: Clock
            });
          }
        }
      }

      // Extract raw texts
      const rawText = m.en || m[m.sourceLang as keyof typeof m] as string || "";
      const words = rawText.split(/\s+/).map(w => w.replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"']/g, "").trim());

      // 2. Detect Complex Technical Jargon
      const detectedJargon = words.filter(w => {
        const l = w.toLowerCase();
        if (technicalTerms.some(term => l.includes(term))) return true;
        if (l.length >= 11) return true; // generic academic terms
        return false;
      });

      if (detectedJargon.length >= 1) {
        jargonCount++;
        const uniqueJargon = Array.from(new Set(detectedJargon.map(j => j.toLowerCase()))).slice(0, 3);
        computedMoments.push({
          messageId: m.id,
          userName: m.userName,
          timestampStr: tStr,
          timestampVal: tCurr,
          type: 'jargon',
          label: `Jargon: "${detectedJargon[0]}"`,
          preview: `Complex terms used: ${uniqueJargon.join(', ')}`,
          details: `Sentences contain high-density academic vocabulary containing ${detectedJargon.length} difficult words.`,
          color: 'text-purple-400 bg-purple-500/10 border-purple-500/20 hover:bg-purple-500/20',
          icon: Brain
        });
      }

      // 3. Detect Urgency / High Intensity Emphasis
      const urgencyKeywords = ["critical", "severe", "acute", "emergency", "danger", "immediate", "attention", "unstable", "shock", "warning", "fatal", "rapid", "hazard"];
      const textLower = rawText.toLowerCase();
      const hasUrgentWord = urgencyKeywords.some(keyword => textLower.includes(keyword));
      const hasEmphasis = rawText.includes("!!") || rawText.includes("??") || words.some(w => w.length >= 5 && w === w.toUpperCase() && !/^\d+$/.test(w));

      if (hasUrgentWord || hasEmphasis) {
        urgencyCount++;
        computedMoments.push({
          messageId: m.id,
          userName: m.userName,
          timestampStr: tStr,
          timestampVal: tCurr,
          type: 'urgency',
          label: hasUrgentWord ? "Urgent Content" : "High Emphasis",
          preview: `Raw: "${rawText.substring(0, 60)}${rawText.length > 60 ? '...' : ''}"`,
          details: hasUrgentWord 
            ? `Contains medical/critical terms signifying immediate clinical action.` 
            : `Contains strong emphasis markers (shouting, multiple punctuation).`,
          color: 'text-rose-400 bg-rose-500/10 border-rose-500/20 hover:bg-rose-500/20',
          icon: AlertTriangle
        });
      }
    });

    return {
      moments: computedMoments,
      stats: { jargonCount, pauseCount, urgencyCount, totalPauseDuration },
      firstTime: firstMsgTime,
      lastTime: lastMsgTime,
      durationMs: sessionDuration
    };
  }, [messages]);

  // Apply filters
  const filteredMoments = useMemo(() => {
    return moments.filter(m => activeFilters[m.type]);
  }, [moments, activeFilters]);

  // Format total duration
  const durationText = useMemo(() => {
    if (durationMs <= 0) return "0s";
    const totalSecs = Math.round(durationMs / 1000);
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  }, [durationMs]);

  if (messages.length === 0) return null;

  const toggleFilter = (type: string) => {
    setActiveFilters(prev => ({ ...prev, [type]: !prev[type] }));
  };

  return (
    <div className="bg-[#0b0b0b] border-b border-white/5 p-4 sm:p-5 flex flex-col gap-4 select-none relative z-10">
      
      {/* Upper Status strip / Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-xl bg-white/5 border border-white/5 ${theme.text}`}>
            <Activity size={16} className="animate-pulse" />
          </div>
          <div>
            <h3 className="text-[11px] font-black uppercase tracking-widest text-zinc-100 flex items-center gap-2">
              Linguistic Flow Timeline
              <span className="text-[9px] text-zinc-500 font-mono font-medium lowercase">({durationText} elapsed)</span>
            </h3>
            <p className="text-[9.5px] text-zinc-500 font-light mt-0.5">Tracking cognitive intensity cues, terminology density, and pause dynamics.</p>
          </div>
        </div>

        {/* Diagnostic Metrics */}
        <div className="flex items-center flex-wrap gap-2 text-zinc-400">
          <button 
            onClick={() => toggleFilter('pause')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[9.5px] font-mono tracking-wide transition-all ${
              activeFilters.pause 
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-500 font-bold' 
                : 'bg-transparent border-white/5 hover:border-white/10 text-zinc-500'
            }`}
          >
            <Clock size={11} className={activeFilters.pause ? 'text-amber-500' : 'text-zinc-600'} />
            <span>Pauses ({stats.pauseCount})</span>
          </button>

          <button 
            onClick={() => toggleFilter('jargon')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[9.5px] font-mono tracking-wide transition-all ${
              activeFilters.jargon 
                ? 'bg-purple-500/10 border-purple-500/30 text-purple-400 font-bold' 
                : 'bg-transparent border-white/5 hover:border-white/10 text-zinc-500'
            }`}
          >
            <Brain size={11} className={activeFilters.jargon ? 'text-purple-400' : 'text-zinc-600'} />
            <span>Jargon ({stats.jargonCount})</span>
          </button>

          <button 
            onClick={() => toggleFilter('urgency')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[9.5px] font-mono tracking-wide transition-all ${
              activeFilters.urgency 
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-400 font-bold' 
                : 'bg-transparent border-white/5 hover:border-white/10 text-zinc-500'
            }`}
          >
            <AlertTriangle size={11} className={activeFilters.urgency ? 'text-rose-400' : 'text-zinc-600'} />
            <span>Urgency ({stats.urgencyCount})</span>
          </button>

          <button 
            onClick={() => setIsTimelineCollapsed(!isTimelineCollapsed)}
            className="p-1 px-2 rounded bg-zinc-900 border border-white/5 hover:border-white/10 text-[9px] text-zinc-500 hover:text-white transition-colors"
            title={isTimelineCollapsed ? "Maximize Timeline" : "Minimize Timeline"}
          >
            {isTimelineCollapsed ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {!isTimelineCollapsed && (
          <motion.div 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden flex flex-col gap-4"
          >
            {/* Horizontal Timeline bar mapping chronological duration */}
            <div className="relative h-12 bg-white/5 rounded-xl border border-white/5 flex items-center px-4 overflow-hidden shadow-inner select-none mt-2">
              <span className="absolute left-2.5 bottom-1 text-[8px] font-mono text-zinc-600 uppercase">START</span>
              <span className="absolute right-2.5 bottom-1 text-[8px] font-mono text-zinc-600 uppercase">END</span>

              {/* Progress Line Track */}
              <div className="relative w-full h-1 bg-zinc-800 rounded-full my-auto flex items-center px-2">
                {filteredMoments.map((moment) => {
                  const percent = durationMs > 0 
                    ? ((moment.timestampVal - firstTime) / durationMs) * 100 
                    : 50;

                  const isHovered = hoveredMomentId === moment.messageId;

                  // Pick visual colors based on category
                  let markerBg = 'bg-amber-500 hover:scale-125';
                  let pulseColor = 'bg-amber-500';
                  if (moment.type === 'jargon') {
                    markerBg = 'bg-purple-500 hover:scale-125';
                    pulseColor = 'bg-purple-500';
                  } else if (moment.type === 'urgency') {
                    markerBg = 'bg-rose-500 hover:scale-125';
                    pulseColor = 'bg-rose-500';
                  }

                  return (
                    <div 
                      key={`${moment.messageId}-${moment.type}`}
                      className="absolute -translate-x-1/2 cursor-pointer z-20 group"
                      style={{ left: `${Math.max(2, Math.min(percent, 98))}%` }}
                      onClick={() => onJump(moment.messageId)}
                      onMouseEnter={() => setHoveredMomentId(moment.messageId)}
                      onMouseLeave={() => setHoveredMomentId(null)}
                    >
                      {/* Interaction dot */}
                      <span className={`block w-3.5 h-3.5 rounded-full border border-black transition-all shadow ${markerBg} relative`}>
                        {isHovered && (
                          <span className={`absolute inset-0 rounded-full animate-ping opacity-60 ${pulseColor}`} />
                        )}
                      </span>

                      {/* Micro floating Tooltip on hovering specific dot */}
                      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[100] w-64 bg-[#141414] border border-white/10 rounded-xl p-3 shadow-2xl invisible group-hover:visible transition-all opacity-0 group-hover:opacity-100 leading-relaxed text-zinc-300 pointer-events-none scale-95 group-hover:scale-100">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[9px] font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
                            {moment.type === 'pause' && <Clock size={10} className="text-amber-500" />}
                            {moment.type === 'jargon' && <Brain size={10} className="text-purple-400" />}
                            {moment.type === 'urgency' && <AlertTriangle size={10} className="text-rose-400" />}
                            {moment.label}
                          </span>
                          <span className="text-[8px] font-mono text-zinc-500">{moment.timestampStr}</span>
                        </div>
                        <div className="text-[10px] text-zinc-200 mt-1 font-medium">{moment.userName} said:</div>
                        <div className="text-[10px] text-zinc-400 italic line-clamp-2 mt-0.5 bg-black/30 p-1.5 rounded border border-white/5 font-light">
                          "{moment.preview}"
                        </div>
                        <div className="text-[8px] uppercase tracking-wider text-zinc-600 mt-1.5 font-bold flex items-center gap-1">
                          <Eye size={8} /> CLICK TO JUMP MOMENT
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* List of filtered cards for direct jump */}
            <div className="flex items-center gap-3 overflow-x-auto pb-1 select-none scrollbar-thin scrollbar-thumb-zinc-800">
              {filteredMoments.length === 0 ? (
                <div className="text-[10px] font-mono text-zinc-600 uppercase tracking-widest py-3 mx-auto flex items-center gap-2">
                  <Info size={11} /> No intensity moments discovered matching active filter protocols
                </div>
              ) : (
                filteredMoments.slice(0, 12).map((m) => {
                  const Icon = m.icon;
                  return (
                    <motion.div
                      key={`${m.messageId}-${m.type}`}
                      whileHover={{ y: -2 }}
                      onClick={() => onJump(m.messageId)}
                      className={`flex-shrink-0 min-w-[210px] sm:min-w-[240px] max-w-[280px] p-3 rounded-xl border cursor-pointer transition-all ${m.color} flex flex-col justify-between`}
                    >
                      <div className="flex justify-between items-start">
                        <div className="flex items-center gap-1.5 font-bold text-[10px] uppercase tracking-wider text-zinc-100">
                          <Icon size={11} className={
                            m.type === 'pause' ? 'text-amber-500' :
                            m.type === 'jargon' ? 'text-purple-400' : 'text-rose-400'
                          } />
                          <span className="truncate">{m.label}</span>
                        </div>
                        <span className="text-[8px] font-mono text-zinc-500 shrink-0 ml-1.5">{m.timestampStr}</span>
                      </div>

                      <p className="text-[10px] text-zinc-300 leading-snug font-light mt-1.5 truncate">
                        {m.userName}: "{m.preview.replace(/^Raw: /, '')}"
                      </p>

                      <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-white/5 text-[8.5px] text-zinc-500">
                        <span className="font-medium truncate max-w-[150px]">{m.details}</span>
                        <ChevronRight size={10} className="text-zinc-600" />
                      </div>
                    </motion.div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
