import { z } from "zod";
import { outputLanguageSchema } from "./schemas";
import { formatSecondsToTimestamp } from "./transcriptPipeline";
import { isValidYouTubeVideoId } from "./youtube";

export const summaryDepthSchema = z.enum([
  "quick",
  "standard",
  "detailed",
  "topic_wise",
  "chapter_wise"
]);

export const generateSummarySchema = z.object({
  videoId: z.string().trim().refine((val) => isValidYouTubeVideoId(val), {
    message: "Must be a valid 11-character YouTube video ID"
  }),
  depth: summaryDepthSchema.default("standard"),
  language: outputLanguageSchema.default("english"),
  forceRegenerate: z.boolean().optional().default(false)
});

export const generateNotesSchema = z.object({
  videoId: z.string().trim().refine((val) => isValidYouTubeVideoId(val), {
    message: "Must be a valid 11-character YouTube video ID"
  }),
  language: outputLanguageSchema.default("english"),
  selectedChunkIndices: z.array(z.number().int().min(0)).optional(),
  selectedSectionText: z.string().trim().max(12_000).optional(),
  focusExamOriented: z.boolean().optional().default(true),
  forceRegenerate: z.boolean().optional().default(false)
});

export const updateNotesSchema = z.object({
  customMarkdown: z.string().max(100_000).optional(),
  isSaved: z.boolean().optional()
});

export type SummaryDepth = z.infer<typeof summaryDepthSchema>;
export type GenerateSummaryInput = z.infer<typeof generateSummarySchema>;
export type GenerateNotesInput = z.infer<typeof generateNotesSchema>;
export type UpdateNotesInput = z.infer<typeof updateNotesSchema>;

export interface SummarySection {
  title: string;
  startSeconds: number;
  endSeconds: number;
  summary: string;
  bulletPoints: string[];
}

export interface SummaryDto {
  id: string;
  videoId: string;
  transcriptRef: string;
  depth: SummaryDepth;
  language: "english" | "hinglish";
  overview: string;
  keyTakeaways: string[];
  sections: SummarySection[];
  hierarchicalUsed: boolean;
  isSaved: boolean;
  modelUsed: string;
  createdAt: string;
  updatedAt: string;
}

export interface NoteDefinition {
  term: string;
  definition: string;
  startSeconds?: number;
}

export interface NoteConcept {
  title: string;
  explanation: string;
  startSeconds?: number;
}

export interface NoteExample {
  title: string;
  description: string;
  startSeconds?: number;
}

export interface NoteFormula {
  name: string;
  expression: string;
  explanation: string;
  startSeconds?: number;
}

export interface NoteTechnicalExplanation {
  topic: string;
  explanation: string;
  startSeconds?: number;
}

export interface NoteExamPoint {
  point: string;
  highYieldReason: string;
  startSeconds?: number;
}

export interface NoteTimestampReference {
  label: string;
  startSeconds: number;
}

export interface NotesDto {
  id: string;
  videoId: string;
  transcriptRef: string;
  language: "english" | "hinglish";
  selectedChunkIndices?: number[];
  definitions: NoteDefinition[];
  importantConcepts: NoteConcept[];
  examples: NoteExample[];
  formulas: NoteFormula[];
  technicalExplanations: NoteTechnicalExplanation[];
  examOrientedNotes: NoteExamPoint[];
  timestampReferences: NoteTimestampReference[];
  customMarkdown?: string;
  isSaved: boolean;
  modelUsed: string;
  createdAt: string;
  updatedAt: string;
}

export const SUMMARY_DEPTH_OPTIONS: readonly {
  id: SummaryDepth;
  label: string;
  description: string;
}[] = [
  { id: "quick", label: "Quick", description: "Concise TL;DR & core takeaways" },
  { id: "standard", label: "Standard", description: "Balanced lecture overview" },
  { id: "detailed", label: "Detailed", description: "In-depth comprehensive breakdown" },
  { id: "topic_wise", label: "Topic-wise", description: "Grouped by key concepts & themes" },
  { id: "chapter_wise", label: "Chapter-wise", description: "Chronological timestamped chapters" }
] as const;

/**
 * Formats a SummaryDto into clean Markdown for clipboard copying or export.
 */
export function formatSummaryAsMarkdown(summary: SummaryDto, videoTitle?: string): string {
  const lines: string[] = [];
  lines.push(`# ${videoTitle ?? `Video ${summary.videoId}`} — Summary (${summary.depth})`);
  lines.push("");
  lines.push("## Overview");
  lines.push(summary.overview);
  lines.push("");

  if (summary.keyTakeaways.length > 0) {
    lines.push("## Key Takeaways");
    for (const item of summary.keyTakeaways) {
      lines.push(`- ${item}`);
    }
    lines.push("");
  }

  if (summary.sections.length > 0) {
    lines.push("## Sections");
    for (const section of summary.sections) {
      const ts = formatSecondsToTimestamp(section.startSeconds);
      lines.push(`### [${ts}] ${section.title}`);
      lines.push(section.summary);
      for (const bullet of section.bulletPoints) {
        lines.push(`- ${bullet}`);
      }
      lines.push("");
    }
  }

  return lines.join("\n").trim();
}

/**
 * Formats a NotesDto into clean Markdown for clipboard copying, editing, or export.
 */
export function formatNotesAsMarkdown(notes: NotesDto, videoTitle?: string): string {
  if (notes.customMarkdown && notes.customMarkdown.trim().length > 0) {
    return notes.customMarkdown;
  }

  const lines: string[] = [];
  lines.push(`# ${videoTitle ?? `Video ${notes.videoId}`} — Study Notes`);
  lines.push("");

  if (notes.definitions.length > 0) {
    lines.push("## Definitions");
    for (const d of notes.definitions) {
      const ts = d.startSeconds !== undefined ? ` [${formatSecondsToTimestamp(d.startSeconds)}]` : "";
      lines.push(`- **${d.term}**${ts}: ${d.definition}`);
    }
    lines.push("");
  }

  if (notes.importantConcepts.length > 0) {
    lines.push("## Important Concepts");
    for (const c of notes.importantConcepts) {
      const ts = c.startSeconds !== undefined ? ` [${formatSecondsToTimestamp(c.startSeconds)}]` : "";
      lines.push(`- **${c.title}**${ts}: ${c.explanation}`);
    }
    lines.push("");
  }

  if (notes.formulas.length > 0) {
    lines.push("## Formulas");
    for (const f of notes.formulas) {
      lines.push(`- **${f.name}**: \`${f.expression}\` — ${f.explanation}`);
    }
    lines.push("");
  }

  if (notes.examples.length > 0) {
    lines.push("## Examples");
    for (const ex of notes.examples) {
      lines.push(`- **${ex.title}**: ${ex.description}`);
    }
    lines.push("");
  }

  if (notes.technicalExplanations.length > 0) {
    lines.push("## Technical Explanations");
    for (const tech of notes.technicalExplanations) {
      lines.push(`- **${tech.topic}**: ${tech.explanation}`);
    }
    lines.push("");
  }

  if (notes.examOrientedNotes.length > 0) {
    lines.push("## Exam-Oriented Notes");
    for (const exam of notes.examOrientedNotes) {
      lines.push(`- ${exam.point} *(Why important: ${exam.highYieldReason})*`);
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}
