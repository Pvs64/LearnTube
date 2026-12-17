import type {
  NoteConcept,
  NoteDefinition,
  NoteExamPoint,
  NoteExample,
  NoteFormula,
  NoteTechnicalExplanation,
  NoteTimestampReference
} from "@learntube/shared";
import { type Document, type Model, Schema, type Types, model } from "mongoose";

export interface NotesDocument extends Document {
  ownerId: Types.ObjectId;
  transcriptRef: Types.ObjectId;
  videoRef: Types.ObjectId;
  videoId: string;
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
  createdAt: Date;
  updatedAt: Date;
}

const notesSchema = new Schema<NotesDocument>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    transcriptRef: {
      type: Schema.Types.ObjectId,
      ref: "Transcript",
      required: true,
      index: true
    },
    videoRef: { type: Schema.Types.ObjectId, ref: "Video", required: true, index: true },
    videoId: { type: String, required: true, index: true },
    language: {
      type: String,
      enum: ["english", "hinglish"],
      required: true
    },
    selectedChunkIndices: { type: [Number], default: undefined },
    definitions: { type: Schema.Types.Mixed, default: [] },
    importantConcepts: { type: Schema.Types.Mixed, default: [] },
    examples: { type: Schema.Types.Mixed, default: [] },
    formulas: { type: Schema.Types.Mixed, default: [] },
    technicalExplanations: { type: Schema.Types.Mixed, default: [] },
    examOrientedNotes: { type: Schema.Types.Mixed, default: [] },
    timestampReferences: { type: Schema.Types.Mixed, default: [] },
    customMarkdown: { type: String },
    isSaved: { type: Boolean, default: false, index: true },
    modelUsed: { type: String, default: "gpt-4o-mini" }
  },
  { timestamps: true, collection: "notes" }
);

notesSchema.index({ ownerId: 1, videoId: 1, language: 1 }, { unique: true });

export const NotesModel: Model<NotesDocument> = model<NotesDocument>("Notes", notesSchema);
