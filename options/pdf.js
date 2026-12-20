// A plain PDF of resume text: one column, real selectable text in standard fonts, so applicant
// tracking systems can read it. No library: Helvetica and Helvetica-Bold with WinAnsi encoding.
(function (root) {
  const AP = (root.AP = root.AP || {});

  // Character widths (1/1000 em) for codes 32-126.
  const WR = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const WB = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
    975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
    333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
  const HI = { 0x80: [556, 556], 0x85: [1000, 1000], 0x91: [222, 278], 0x92: [222, 278], 0x93: [333, 500], 0x94: [333, 500], 0x95: [350, 350], 0x96: [556, 556], 0x97: [1000, 1000], 0x99: [1000, 1000], 0xa9: [737, 737], 0xae: [737, 737], 0xb0: [400, 400], 0xb7: [278, 278] };
  const width1 = (c, bold) => {
    if (c >= 32 && c <= 126) return (bold ? WB : WR)[c - 32];
    if (HI[c]) return HI[c][bold ? 1 : 0];
    if (c >= 0xc0 && c <= 0xde) return 722;
    if (c >= 0xdf) return bold ? 611 : 556;
    return 500;
  };

  // Text to WinAnsi bytes. Characters the standard fonts don't have get a close stand-in.
  const WIN = { "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e,
    "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f };
  const SUB = { "₹": "INR ", "→": "->", "←": "<-", "↔": "<->", "●": "•", "▪": "•", "◦": "•", "‣": "•", "■": "•", "◆": "•", "★": "*", "✓": "", "✔": "",
    "\u00a0": " ", "\u2009": " ", "\u2002": " ", "\u2003": " ", "\u200b": "", "\ufeff": "", "−": "-", "‐": "-", "‑": "-", "′": "'", "″": "\"" };
  function encode(str) {
    const out = [];
    for (let ch of String(str || "")) {
      if (SUB[ch] !== undefined) { for (const c of SUB[ch]) out.push(WIN[c] || c.charCodeAt(0)); continue; }
      const code = ch.codePointAt(0);
      if (code === 9) { out.push(32); continue; }
      if (code >= 32 && code <= 126) out.push(code);
      else if (WIN[ch]) out.push(WIN[ch]);
      else if (code >= 0xa0 && code <= 0xff) out.push(code);
      else {
        ch = ch.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
        const c = ch.codePointAt(0);
        out.push(c >= 32 && c <= 126 ? c : 63); // "?"
      }
    }
    return out;
  }
  const widthOf = (bytes, size, bold, cs = 0) => bytes.reduce((w, c) => w + (width1(c, bold) * size) / 1000 + cs, 0);
  const pdfStr = (bytes) => bytes.map((c) => (c === 40 || c === 41 || c === 92 ? "\\" + String.fromCharCode(c) : c < 32 || c > 126 ? "\\" + c.toString(8).padStart(3, "0") : String.fromCharCode(c))).join("");

  // Break into lines no wider than maxw, at spaces; a word too long for a line is split.
  function wrap(bytes, size, bold, maxw, cs = 0) {
    const words = [];
    let cur = [];
    for (const c of bytes) { if (c === 32) { if (cur.length) words.push(cur); cur = []; } else cur.push(c); }
    if (cur.length) words.push(cur);
    const space = widthOf([32], size, bold, cs);
    const lines = [];
    let line = [], w = 0;
    for (let word of words) {
      let ww = widthOf(word, size, bold, cs);
      while (ww > maxw) { // a very long word (a URL): cut it to fit
        if (line.length) { lines.push(line); line = []; w = 0; }
        let k = 1;
        while (k < word.length && widthOf(word.slice(0, k + 1), size, bold, cs) <= maxw) k++;
        lines.push(word.slice(0, k));
        word = word.slice(k);
        ww = widthOf(word, size, bold, cs);
      }
      if (!word.length) continue;
      if (line.length && w + space + ww > maxw) { lines.push(line); line = []; w = 0; }
      if (line.length) { line.push(32); w += space; }
      line.push(...word);
      w += ww;
    }
    if (line.length) lines.push(line);
    return lines.length ? lines : [[]];
  }

  const HEAD = /^(professional\s+)?(summary|profile|objective|about( me)?|(work|professional|relevant)?\s*experience|employment( history)?|work history|education|academic background|((technical|core|key)\s+)?skills( (&|and) tools)?|tools|technologies|projects|((selected|key|personal|academic)\s+)?projects|certifications?|licenses|publications|awards|honou?rs|achievements|accomplishments|languages|interests|volunteer(ing)?( experience)?|research|leadership|activities|courses|coursework|training|references)\s*:?$/i;
  const isHeading = (t) => t.length <= 48 && (HEAD.test(t) || (/^[A-Z][A-Z0-9 &/,'-]{2,}$/.test(t) && /[A-Z]{3}/.test(t)));
  const isRole = (t) => t.length < 120 && !/[.]$/.test(t) && /\b(19|20)\d{2}\b/.test(t) && /(\b(19|20)\d{2}\b.*(\b(19|20)\d{2}\b|present|current|now)|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(19|20)\d{2})/i.test(t);
  const BUL = /^\s*[-•*●▪◦‣–]\s+/;

  // Returns the PDF as a binary string (one character per byte). btoa() it, or turn it into bytes.
  AP.resumePdf = function (text, { title = "Resume", paper = "a4" } = {}) {
    const [PW, PH] = paper === "letter" ? [612, 792] : [595.28, 841.89];
    const M = 54, TOP = 52, BOTTOM = 54, MAXW = PW - 2 * M;
    const INK = "0.10 0.12 0.18 rg", MUTED = "0.36 0.40 0.48 rg", ACCENT = "0.27 0.25 0.78 rg";
    const pages = [];
    let ops = [], y = PH - TOP;
    const newPage = () => { pages.push(ops.join("\n")); ops = []; y = PH - TOP; };
    const room = (h) => { if (y - h < BOTTOM) newPage(); };
    const put = (bytes, x, size, bold, color, cs = 0) => ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${color} ${cs ? `${cs} Tc ` : ""}1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${pdfStr(bytes)}) Tj ET`);
    const para = (str, { size = 10, bold = false, color = INK, lh = size * 1.36, indent = 0, bullet = false, cs = 0 } = {}) => {
      const lines = wrap(encode(str), size, bold, MAXW - indent - (bullet ? 12 : 0), cs);
      lines.forEach((ln, i) => {
        room(lh);
        y -= lh;
        if (bullet && i === 0) put([0x95], M + indent + 1, size, false, color);
        put(ln, M + indent + (bullet ? 12 : 0), size, bold, color, cs);
      });
    };

    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    let i = 0;
    while (i < lines.length && !lines[i].trim()) i++;
    // The first line is your name; the short lines right under it are your contact details.
    if (i < lines.length) para(lines[i++].trim(), { size: 20, bold: true, lh: 25 });
    let contact = 0;
    while (i < lines.length && contact < 3) {
      const t = lines[i].trim();
      if (!t || isHeading(t) || t.length > 160) break;
      para(t, { size: 9.5, color: MUTED, lh: 13 });
      i++; contact++;
    }
    y -= 6;
    let blank = false;
    for (; i < lines.length; i++) {
      const t = lines[i].trim();
      if (!t) { if (!blank) y -= 5; blank = true; continue; }
      blank = false;
      if (isHeading(t)) {
        room(38);
        y -= 10;
        para(t.replace(/:$/, "").toUpperCase(), { size: 10.5, bold: true, color: ACCENT, lh: 14, cs: 0.6 });
        y -= 4;
        ops.push(`0.82 0.84 0.90 RG 0.7 w ${M} ${y.toFixed(2)} m ${(PW - M).toFixed(2)} ${y.toFixed(2)} l S`);
        y -= 2;
      } else if (BUL.test(lines[i])) para(t.replace(BUL, ""), { bullet: true, indent: 4 });
      else if (isRole(t)) { y -= 2; para(t, { size: 10.5, bold: true, lh: 14.5 }); }
      else para(t);
    }
    newPage();

    // Assemble: catalog, pages, two fonts, info, then a page and a content stream per page.
    const objs = [];
    objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
    objs[5] = `<< /Title (${pdfStr(encode(title))}) /Producer (ApplyPilot) /Creator (ApplyPilot) >>`;
    const kids = [];
    pages.forEach((content, k) => {
      const pid = 6 + k * 2;
      kids.push(`${pid} 0 R`);
      objs[pid] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pid + 1} 0 R >>`;
      objs[pid + 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
    });
    objs[2] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${pages.length} >>`;
    let out = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n";
    const at = [];
    for (let n = 1; n < objs.length; n++) { at[n] = out.length; out += `${n} 0 obj\n${objs[n]}\nendobj\n`; }
    const xref = out.length;
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${at.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return out;
  };
  AP.pdfBytes = (bin) => Uint8Array.from(bin, (c) => c.charCodeAt(0));

  if (typeof module !== "undefined" && module.exports) module.exports = AP;
})(typeof globalThis !== "undefined" ? globalThis : this);
