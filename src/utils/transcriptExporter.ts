export function downloadTxtTranscript(sessionDetails: any, messages: any[], activePersonaName: string, languagesMap: Record<string, string>) {
  let output = `===========================================================
HYPATIA TRANSLATION PLATFORM - SESSION TRANSCRIPT ARCHIVE
===========================================================
Session ID: ${sessionDetails?.id || "N/A"}
Created At: ${sessionDetails?.createdAt ? new Date(sessionDetails.createdAt).toLocaleString() : new Date().toLocaleString()}
Context/Field: ${sessionDetails?.context || "General Translation"}
Scientific Expert Persona: ${activePersonaName}
===========================================================\n\n`;

  if (messages.length === 0) {
    output += "(No transcription entries recorded in this session)\n";
  } else {
    messages.forEach((msg, idx) => {
      const timeStr = msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString() : "...";
      output += `[${timeStr}] [${msg.speaker || "Speaker 1"}] ${msg.userName || "Participant"}:\n`;
      
      // Original speech
      if (msg.sourceLang && msg[msg.sourceLang]) {
        const langLabel = languagesMap[msg.sourceLang] || msg.sourceLang.toUpperCase();
        output += `  - ${langLabel} (Original): ${msg[msg.sourceLang]}\n`;
      }
      
      // Translated English if not already in English
      if (msg.sourceLang !== "en" && msg.en) {
        output += `  - English (Translation): ${msg.en}\n`;
      }
      
      // Other translations
      const otherLangs = ["en", "ru", "es", "fr", "pt", "zh", "de", "ar", "sv"];
      otherLangs.forEach(lang => {
        if (lang !== msg.sourceLang && lang !== "en" && msg[lang]) {
          const langLabel = languagesMap[lang] || lang.toUpperCase();
          output += `  - ${langLabel} (Translation): ${msg[lang]}\n`;
        }
      });
      
      output += "\n";
    });
  }

  output += `\n===========================================================
End of Transcript. Generated via Hypatia Cloud Sync.
===========================================================`;

  const blob = new Blob([output], { type: "text/plain;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", `hypatia-transcript-session-${sessionDetails?.id || "latest"}.txt`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function downloadPdfTranscript(sessionDetails: any, messages: any[], activePersonaName: string, languagesMap: Record<string, string>) {
  const rootStyle = `
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;600;800&family=Playfair+Display:ital,wght@0,600;1,400&family=JetBrains+Mono&display=swap');
    body {
      font-family: 'Inter', sans-serif;
      color: #1a1a1a;
      background-color: #ffffff;
      margin: 0;
      padding: 40px;
      line-height: 1.6;
    }
    .header {
      border-bottom: 2px solid #e1e1e1;
      padding-bottom: 24px;
      margin-bottom: 30px;
    }
    .title {
      font-family: 'Playfair Display', serif;
      font-size: 28px;
      font-weight: 600;
      margin: 0 0 8px 0;
      color: #000000;
    }
    .subtitle {
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 2px;
      color: #888888;
      font-weight: 800;
      margin: 0;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 16px;
      background-color: #f9f9f9;
      border: 1px solid #ededed;
      border-radius: 12px;
      padding: 20px;
      margin-bottom: 40px;
      font-size: 12px;
    }
    .meta-item strong {
      display: block;
      color: #666666;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 1.5px;
      margin-bottom: 4px;
    }
    .meta-item span {
      font-weight: 600;
      color: #111111;
    }
    .timeline-title {
      font-family: 'Playfair Display', serif;
      font-size: 20px;
      font-style: italic;
      border-bottom: 1px solid #ececec;
      padding-bottom: 10px;
      margin-bottom: 24px;
      color: #333333;
    }
    .entry {
      margin-bottom: 30px;
      page-break-inside: avoid;
    }
    .entry-author {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: #555555;
      margin-bottom: 8px;
      display: flex;
      justify-content: space-between;
      border-bottom: 1px dashed #f0f0f0;
      padding-bottom: 4px;
    }
    .entry-author .time {
      font-family: 'JetBrains Mono', monospace;
      color: #999999;
      font-weight: normal;
    }
    .speech-bubble {
      padding-left: 12px;
      border-left: 2px solid #eaeaea;
    }
    .speech-line {
      margin-bottom: 10px;
    }
    .speech-line.source {
      border-left: 2px solid #2563eb;
      padding-left: 8px;
    }
    .speech-tag {
      font-size: 9px;
      font-weight: 800;
      text-transform: uppercase;
      color: #777777;
      margin-bottom: 2px;
    }
    .speech-tag.source {
      color: #2563eb;
    }
    .speech-text {
      font-size: 13.5px;
      color: #222222;
    }
    .footer {
      margin-top: 60px;
      text-align: center;
      font-size: 10px;
      color: #aaaaaa;
      border-top: 1px solid #eeeeee;
      padding-top: 20px;
    }
    @media print {
      body {
        padding: 0;
      }
    }
  `;

  const timelineHtml = messages.map(msg => {
    const timeStr = msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString() : "...";
    
    // Original Speech Line
    let originalHtml = "";
    if (msg.sourceLang && msg[msg.sourceLang]) {
      const label = languagesMap[msg.sourceLang] || msg.sourceLang.toUpperCase();
      originalHtml = `
        <div class="speech-line source">
          <div class="speech-tag source">${label} (Original)</div>
          <div class="speech-text">${msg[msg.sourceLang]}</div>
        </div>
      `;
    }

    // English speech line
    let englishHtml = "";
    if (msg.sourceLang !== "en" && msg.en) {
      englishHtml = `
        <div class="speech-line">
          <div class="speech-tag">English (Translation)</div>
          <div class="speech-text">${msg.en}</div>
        </div>
      `;
    }

    // Other outputs
    const otherLangs = ["en", "ru", "es", "fr", "pt", "zh", "de", "ar", "sv"];
    const otherHtmls = otherLangs.map(lang => {
      if (lang !== msg.sourceLang && lang !== "en" && msg[lang]) {
        const label = languagesMap[lang] || lang.toUpperCase();
        return `
          <div class="speech-line">
            <div class="speech-tag">${label} (Translation)</div>
            <div class="speech-text">${msg[lang]}</div>
          </div>
        `;
      }
      return "";
    }).join("");

    return `
      <div class="entry">
        <div class="entry-author">
          <span>[${msg.speaker || "Speaker 1"}] ${msg.userName || "Participant"}</span>
          <span class="time">${timeStr}</span>
        </div>
        <div class="speech-bubble">
          ${originalHtml}
          ${englishHtml}
          ${otherHtmls}
        </div>
      </div>
    `;
  }).join("");

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "none";
  iframe.style.visibility = "hidden";
  
  document.body.appendChild(iframe);

  const docWrite = iframe.contentWindow?.document || iframe.contentDocument;
  if (!docWrite) {
    console.error("Iframe document inaccessible for printing.");
    return;
  }

  const printDocumentContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <title>Hypatia Session Record - ${sessionDetails?.id || "latest"}</title>
      <style>${rootStyle}</style>
    </head>
    <body>
      <div class="header">
        <h1 class="title">Linguistic Translation Record</h1>
        <p class="subtitle">Generated by Hypatia Cloud Sync Systems</p>
      </div>

      <div class="meta-grid">
        <div class="meta-item">
          <strong>Session ID Archive</strong>
          <span>${sessionDetails?.id || "N/A"}</span>
        </div>
        <div class="meta-item">
          <strong>Linguistic Expert</strong>
          <span>${activePersonaName}</span>
        </div>
        <div class="meta-item">
          <strong>Created At</strong>
          <span>${sessionDetails?.createdAt ? new Date(sessionDetails.createdAt).toLocaleString() : new Date().toLocaleString()}</span>
        </div>
        <div class="meta-item">
          <strong>Scientific Context Folder</strong>
          <span>${sessionDetails?.context || "General Translation Services"}</span>
        </div>
      </div>

      <h2 class="timeline-title">Linguistic Feed Archive</h2>
      <div class="timeline">
        ${messages.length === 0 ? '<p style="color: #888; font-style: italic;">No statements found in this translation pipeline.</p>' : timelineHtml}
      </div>

      <div class="footer">
        <p>Hypatia Automated Linguistic Core System Archive. Confidentially secured on Hypatia Cloud.</p>
      </div>

      <script>
        window.addEventListener('DOMContentLoaded', () => {
          setTimeout(() => {
            window.print();
          }, 500);
        });
      </script>
    </body>
    </html>
  `;

  docWrite.open();
  docWrite.write(printDocumentContent);
  docWrite.close();

  // Remove the iframe after the print dialog finishes/closes
  setTimeout(() => {
    document.body.removeChild(iframe);
  }, 1000 * 60); // Keep for a minute to allow system print dialogue to stay alive safely.
}
