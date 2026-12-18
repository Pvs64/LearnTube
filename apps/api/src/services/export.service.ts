import {
  formatNotesAsMarkdown,
  formatSecondsToTimestamp,
  type ExportFormat,
  type ExportKind,
  type OutputLanguage
} from "@learntube/shared";
import { AppError } from "../lib/errors";
import {
  FlashcardModel,
  FlashcardSetModel,
  NotesModel,
  QuizModel,
  TranscriptModel,
  VideoModel
} from "../models";
import { mapFlashcardSetToDto } from "./revision.service";
import { mapNotesToDto } from "./studyMaterial.service";

export interface ExportResult {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

function escapePdfText(text: string): string {
  // Normalize non-ASCII characters cleanly for standard Helvetica WinAnsi encoding.
  const ascii = text.replace(/[^\x20-\x7E]/g, " ");
  return ascii.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrapLine(line: string, maxChars = 84): string[] {
  if (line.length <= maxChars) return [line];
  const words = line.split(/\s+/);
  const out: string[] = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length > maxChars) {
      if (current) out.push(current.trim());
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) out.push(current.trim());
  return out;
}

/**
 * Generates a valid multi-page PDF 1.4 document using standard Helvetica font
 * with zero native binary dependencies.
 */
export function buildSimplePdfBuffer(title: string, bodyText: string): Buffer {
  const rawLines = [title, "", ...bodyText.replace(/\r\n/g, "\n").split("\n")];
  const wrappedLines: string[] = [];
  for (const line of rawLines) {
    if (!line.trim()) {
      wrappedLines.push("");
    } else {
      wrappedLines.push(...wrapLine(line, 84));
    }
  }

  const linesPerPage = 46;
  const pages: string[][] = [];
  for (let i = 0; i < wrappedLines.length; i += linesPerPage) {
    pages.push(wrappedLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push([title]);

  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Helvetica Font
  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  const pageObjStart = 4;
  const pageRefs = pages.map((_, idx) => `${pageObjStart + idx * 2} 0 R`).join(" ");
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pageRefs}] /Count ${pages.length} >>\nendobj\n`);
  objects.push(
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n"
  );

  for (let p = 0; p < pages.length; p++) {
    const pageObjNum = pageObjStart + p * 2;
    const contentObjNum = pageObjNum + 1;
    const pageLines = pages[p] ?? [];

    const streamLines: string[] = ["BT", "/F1 11 Tf", "50 750 Td", "15 TL"];
    for (let li = 0; li < pageLines.length; li++) {
      const escaped = escapePdfText(pageLines[li] ?? "");
      streamLines.push(`(${escaped}) Tj T*`);
    }
    streamLines.push("ET");
    const streamBody = streamLines.join("\n");

    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${Buffer.byteLength(streamBody, "utf8")} >>\nstream\n${streamBody}\nendstream\nendobj\n`
    );
  }

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "utf8");
}

function formatSrtTime(seconds: number): string {
  const ms = Math.round((seconds % 1) * 1000);
  const whole = Math.floor(seconds);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

function formatVttTime(seconds: number): string {
  return formatSrtTime(seconds).replace(",", ".");
}

function escapeCsvCell(value: string): string {
  const escaped = value.replace(/"/g, '""');
  return `"${escaped}"`;
}

export async function exportOwnedLearningMaterial(options: {
  ownerId: string;
  videoId: string;
  kind: ExportKind;
  format: ExportFormat;
  language: OutputLanguage;
}): Promise<ExportResult> {
  const video = await VideoModel.findOne({ ownerId: options.ownerId, videoId: options.videoId });
  const videoTitle = video?.title ?? `Video ${options.videoId}`;

  if (options.kind === "notes") {
    const doc = await NotesModel.findOne({
      ownerId: options.ownerId,
      videoId: options.videoId,
      language: options.language
    });
    if (!doc) {
      throw AppError.notFound("Notes not found for export");
    }
    const dto = mapNotesToDto(doc);
    if (options.format === "json") {
      return {
        fileName: `${options.videoId}-notes.json`,
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(dto, null, 2), "utf8")
      };
    }

    const markdown = formatNotesAsMarkdown(dto, videoTitle);
    if (options.format === "pdf") {
      const plainBody = markdown.replace(/^#+\s*/gm, "").replace(/\*\*/g, "");
      return {
        fileName: `${options.videoId}-notes.pdf`,
        mimeType: "application/pdf",
        buffer: buildSimplePdfBuffer(`${videoTitle} — Study Notes`, plainBody)
      };
    }

    return {
      fileName: `${options.videoId}-notes.md`,
      mimeType: "text/markdown; charset=utf-8",
      buffer: Buffer.from(markdown, "utf8")
    };
  }

  if (options.kind === "transcript") {
    const transcript = await TranscriptModel.findOne({
      ownerId: options.ownerId,
      videoId: options.videoId
    });
    if (!transcript) {
      throw AppError.notFound("Transcript not found for export");
    }

    if (options.format === "json") {
      return {
        fileName: `${options.videoId}-transcript.json`,
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(transcript.segments, null, 2), "utf8")
      };
    }

    if (options.format === "srt") {
      const srt = transcript.segments
        .map(
          (seg, idx) =>
            `${idx + 1}\n${formatSrtTime(seg.startSeconds)} --> ${formatSrtTime(seg.endSeconds)}\n${seg.text}`
        )
        .join("\n\n");
      return {
        fileName: `${options.videoId}-transcript.srt`,
        mimeType: "application/x-subrip",
        buffer: Buffer.from(srt, "utf8")
      };
    }

    if (options.format === "vtt") {
      const vtt =
        "WEBVTT\n\n" +
        transcript.segments
          .map(
            (seg) =>
              `${formatVttTime(seg.startSeconds)} --> ${formatVttTime(seg.endSeconds)}\n${seg.text}`
          )
          .join("\n\n");
      return {
        fileName: `${options.videoId}-transcript.vtt`,
        mimeType: "text/vtt",
        buffer: Buffer.from(vtt, "utf8")
      };
    }

    const txt = transcript.segments
      .map((s) => `[${formatSecondsToTimestamp(s.startSeconds)}] ${s.text}`)
      .join("\n");
    return {
      fileName: `${options.videoId}-transcript.txt`,
      mimeType: "text/plain; charset=utf-8",
      buffer: Buffer.from(txt, "utf8")
    };
  }

  if (options.kind === "flashcards") {
    const setDoc = await FlashcardSetModel.findOne({
      ownerId: options.ownerId,
      videoId: options.videoId,
      language: options.language
    });
    if (!setDoc) {
      throw AppError.notFound("Flashcard set not found for export");
    }
    const cards = await FlashcardModel.find({ setRef: setDoc._id }).sort({ index: 1 });
    const dto = mapFlashcardSetToDto(setDoc, cards);

    if (options.format === "json") {
      return {
        fileName: `${options.videoId}-flashcards.json`,
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(dto.cards, null, 2), "utf8")
      };
    }

    if (options.format === "csv") {
      const rows = [
        "Question,Answer,Topic,Difficulty",
        ...dto.cards.map((c) =>
          [c.question, c.answer, c.topic, c.difficulty].map(escapeCsvCell).join(",")
        )
      ].join("\n");
      return {
        fileName: `${options.videoId}-flashcards.csv`,
        mimeType: "text/csv; charset=utf-8",
        buffer: Buffer.from(rows, "utf8")
      };
    }

    const md = [
      `# ${videoTitle} — Flashcards`,
      "",
      ...dto.cards.map(
        (c, idx) => `### ${idx + 1}. ${c.question}\n**Answer:** ${c.answer}\n*Topic: ${c.topic} | Difficulty: ${c.difficulty}*`
      )
    ].join("\n\n");
    return {
      fileName: `${options.videoId}-flashcards.md`,
      mimeType: "text/markdown; charset=utf-8",
      buffer: Buffer.from(md, "utf8")
    };
  }

  // Quiz export
  const quiz = await QuizModel.findOne({
    ownerId: options.ownerId,
    videoId: options.videoId,
    language: options.language
  }).sort({ createdAt: -1 });
  if (!quiz) {
    throw AppError.notFound("Quiz not found for export");
  }

  if (options.format === "json") {
    return {
      fileName: `${options.videoId}-quiz.json`,
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(quiz.questions, null, 2), "utf8")
    };
  }

  const quizMd = [
    `# ${videoTitle} — Practice Quiz`,
    "",
    ...quiz.questions.map((q, idx) => {
      const opts = q.options.map((o, oIdx) => `- ${String.fromCharCode(65 + oIdx)}. ${o}`).join("\n");
      const ansLetter = String.fromCharCode(65 + q.correctOptionIndex);
      return `### Q${idx + 1}. ${q.question}\n${opts}\n\n**Answer:** ${ansLetter}\n**Explanation:** ${q.explanation}`;
    })
  ].join("\n\n");

  return {
    fileName: `${options.videoId}-quiz.md`,
    mimeType: "text/markdown; charset=utf-8",
    buffer: Buffer.from(quizMd, "utf8")
  };
}
