import { z } from "zod";
import { outputLanguageSchema } from "./schemas";
import type { TranscriptParagraph } from "./transcript";
import { isValidYouTubeVideoId } from "./youtube";

export const translateTranscriptSchema = z.object({
  videoId: z.string().trim().refine((val) => isValidYouTubeVideoId(val), {
    message: "Must be a valid 11-character YouTube video ID"
  }),
  targetLanguage: outputLanguageSchema,
  forceRegenerate: z.boolean().optional().default(false)
});

export const translateSelectionSchema = z.object({
  videoId: z
    .string()
    .trim()
    .refine((val) => isValidYouTubeVideoId(val), {
      message: "Must be a valid 11-character YouTube video ID"
    })
    .optional(),
  text: z.string().trim().min(1, "Selected text is required").max(8000),
  targetLanguage: outputLanguageSchema,
  contextHint: z.string().trim().max(500).optional()
});

export type TranslateTranscriptInput = z.infer<typeof translateTranscriptSchema>;
export type TranslateSelectionInput = z.infer<typeof translateSelectionSchema>;

export interface TranslatedParagraph {
  index: number;
  startSeconds: number;
  endSeconds: number;
  originalText: string;
  translatedText: string;
}

export interface TranslationDto {
  id: string;
  videoId: string;
  transcriptRef: string;
  targetLanguage: "english" | "hinglish";
  sourceLanguage: string;
  translatedText: string;
  paragraphs: TranslatedParagraph[];
  preservedTerms: string[];
  modelUsed: string;
  createdAt: string;
  updatedAt: string;
}

export interface TranslateSelectionResultDto {
  targetLanguage: "english" | "hinglish";
  originalText: string;
  translatedText: string;
  preservedTerms: string[];
}

export type TranscriptRepresentationMode = "original" | "normalized" | "translated";

const DEVANAGARI_SCRIPT_REGEX = /[\u0900-\u097F]/;

/**
 * Checks whether text contains Devanagari characters (which must not appear in Hinglish output).
 */
export function containsDevanagariScript(text: string): boolean {
  return DEVANAGARI_SCRIPT_REGEX.test(text);
}

const TECHNICAL_TERM_REGEX =
  /\bO\([^)]+\)|\bB\+\s*Tree\b|\b(?:[A-Z]{2,}[0-9]*|[0-9]+[A-Z]{2,}|[A-Z][a-z]+[A-Z][A-Za-z0-9]*|SQL|API|HTTP|HTTPS|TCP\/IP|ACID|DBMS|JSON|JWT|REST|RAG|LLM|CPU|GPU|RAM)\b/g;

/**
 * Extracts technical acronyms, complexity notations, and alphanumeric terms
 * that should be preserved verbatim across English and Hinglish translations.
 */
export function extractTechnicalTerms(text: string): string[] {
  const matches = text.match(TECHNICAL_TERM_REGEX) ?? [];
  return Array.from(new Set(matches.map((m) => m.trim())));
}

/**
 * Builds the canonical system prompt for English or Roman-script Hinglish translation.
 */
export function buildTranslationSystemPrompt(targetLanguage: "english" | "hinglish"): string {
  if (targetLanguage === "english") {
    return [
      "You are the LearnTube AI Language Engine.",
      "Translate and normalize the provided educational transcript into clear, professional, natural English.",
      "Rules:",
      "1. Preserve all technical terms, formulas, acronyms, code identifiers, and speaker labels exactly (e.g., 2NF, 3NF, B+ Tree, SQL, O(log n), Speaker 1).",
      "2. Keep the exact factual meaning without adding or omitting concepts.",
      "3. Maintain a 1-to-1 correspondence with the numbered input paragraphs."
    ].join("\n");
  }

  return [
    "You are the LearnTube AI Language Engine.",
    "Translate and adapt the provided educational transcript into natural Hinglish (conversational Hindi-English mix written strictly in Roman script).",
    "Rules:",
    "1. NEVER use Devanagari script; write Hindi words naturally in Roman/Latin letters (e.g., 'samajhte hain', 'matlab', 'kyunki', 'isliye').",
    "2. NEVER output pure Hindi; keep educational and technical vocabulary in English.",
    "3. Preserve all technical terms, formulas, acronyms, code identifiers, and speaker labels verbatim (e.g., 2NF, 3NF, B+ Tree, SQL, O(log n), Speaker 1).",
    "4. Maintain a 1-to-1 correspondence with the numbered input paragraphs."
  ].join("\n");
}

/**
 * Aligns translated paragraph strings 1:1 with source normalized paragraphs and timestamps.
 */
export function alignTranslatedParagraphs(
  sourceParagraphs: readonly TranscriptParagraph[],
  translatedTexts: readonly string[]
): TranslatedParagraph[] {
  return sourceParagraphs.map((para, idx) => ({
    index: para.index,
    startSeconds: para.startSeconds,
    endSeconds: para.endSeconds,
    originalText: para.text,
    translatedText: (translatedTexts[idx] ?? para.text).trim()
  }));
}
