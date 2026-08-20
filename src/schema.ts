import { z } from "zod";

export const CitationSchema = z.object({
  id: z.string(),
  kind: z.string(),
  summary: z.string(),
});

export const CompletenessCountsSchema = z.object({
  claimed: z.number().int().nonnegative(),
  present: z.number().int().nonnegative(),
  stubsUnmatched: z.number().int().nonnegative(),
  unmerged: z.number().int().nonnegative(),
});

export const RevivalItemSchema = z.object({
  item: z.string(),
  reason: z.string(),
  evidenceIds: z.array(z.string()),
});

export const TimelineEventKindSchema = z.enum([
  "origin",
  "rewrite",
  "dep-shift",
  "release",
  "maintainer-change",
  "stall",
  "archived",
  "fork",
  "security",
  "community",
  "roadmap-milestone",
]);

export const TimelineEventSchema = z.object({
  id: z.string(),
  at: z.string(),
  year: z.number().int(),
  kind: TimelineEventKindSchema,
  label: z.string(),
  summary: z.string(),
  evidenceIds: z.array(z.string()),
  source: z.enum(["collector", "research"]),
});

export const RoadmapItemSchema = z.object({
  name: z.string(),
  status: z.enum(["shipped", "in_progress", "planned", "abandoned", "rejected"]),
  sources: z.array(z.enum(["readme", "issue", "pr", "branch", "todo", "deleted"])),
  evidenceIds: z.array(z.string()),
  firstSeenAt: z.string().optional(),
  lastSignalAt: z.string().optional(),
});

export const EvolutionStorySchema = z.object({
  timeline: z.array(TimelineEventSchema),
  roadmap: z.array(RoadmapItemSchema),
  revival: z.object({
    preserve: z.array(RevivalItemSchema),
    discard: z.array(RevivalItemSchema),
    summary: z.string(),
  }),
});

export const ReconstructionCardSchema = z.object({
  originallyIntended: z.string(),
  stoppedBecause: z.string(),
  mostLikelyMissingFeature: z.string(),
  architectureFrom: z.string(),
  architectureTo: z.string(),
  completenessPercent: z.number().int().min(0).max(100),
  completenessFormula: z.string(),
  completenessCounts: CompletenessCountsSchema,
  transitionNote: z.string().optional(),
  evidenceIds: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  citations: z.array(CitationSchema),
  evolutionSummary: z.string(),
  revivalSummary: z.string(),
  revivalPreserve: z.array(RevivalItemSchema),
  revivalDiscard: z.array(RevivalItemSchema),
});

export type Citation = z.infer<typeof CitationSchema>;
export type CompletenessCounts = z.infer<typeof CompletenessCountsSchema>;
export type ReconstructionCard = z.infer<typeof ReconstructionCardSchema>;
export type RevivalItem = z.infer<typeof RevivalItemSchema>;
export type EvolutionStoryParsed = z.infer<typeof EvolutionStorySchema>;

export const ExternalRefSchema = z.object({
  url: z.string(),
  title: z.string(),
  kind: z.string(),
  quote: z.string().optional(),
});

export type ExternalRef = z.infer<typeof ExternalRefSchema>;

export const ResearchScratchSchema = z.object({
  narrative: z.string(),
  externalRefs: z.array(ExternalRefSchema),
  externalEvolutionEvents: z.array(TimelineEventSchema).default([]),
});

export type ResearchScratch = z.infer<typeof ResearchScratchSchema>;

const revivalItemJson = {
  type: "object",
  properties: {
    item: { type: "string" },
    reason: { type: "string" },
    evidenceIds: { type: "array", items: { type: "string" } },
  },
  required: ["item", "reason", "evidenceIds"],
} as const;

/** JSON Schema for xAI card pass. additionalProperties:false only on the ROOT object. */
export const RECONSTRUCTION_CARD_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    originallyIntended: {
      type: "string",
      description: "What the original author was trying to build (X). Cite evidence; do not upgrade a hobby into a platform.",
    },
    stoppedBecause: {
      type: "string",
      description: "Highest-evidence hypothesis for why development stopped (Y). Do not invent burnout.",
    },
    mostLikelyMissingFeature: {
      type: "string",
      description: "Missing feature Z. MUST already appear in TODOs, open issues, or unmerged branches.",
    },
    architectureFrom: {
      type: "string",
      description: "Architecture A. Use the computed transition; do not invent a stack.",
    },
    architectureTo: {
      type: "string",
      description: "Architecture B. If no transition, repeat A.",
    },
    completenessPercent: {
      type: "integer",
      description: "Must equal the collector-computed N. Do not invent a percentage.",
    },
    completenessFormula: { type: "string" },
    completenessCounts: {
      type: "object",
      properties: {
        claimed: { type: "integer" },
        present: { type: "integer" },
        stubsUnmatched: { type: "integer" },
        unmerged: { type: "integer" },
      },
      required: ["claimed", "present", "stubsUnmatched", "unmerged"],
    },
    transitionNote: { type: "string" },
    evidenceIds: {
      type: "array",
      items: { type: "string" },
    },
    confidence: { type: "number" },
    citations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          kind: { type: "string" },
          summary: { type: "string" },
        },
        required: ["id", "kind", "summary"],
      },
    },
    evolutionSummary: {
      type: "string",
      description: "2–3 sentence evolutionary arc. Do not invent dates; use the collector timeline.",
    },
    revivalSummary: {
      type: "string",
      description: "If reviving today: what to preserve, what to throw away, and why.",
    },
    revivalPreserve: {
      type: "array",
      description: "What to keep if reviving. Each item MUST cite evidenceIds from the timeline or roadmap.",
      items: revivalItemJson,
    },
    revivalDiscard: {
      type: "array",
      description: "What to throw away if reviving. Each item MUST cite evidenceIds from the timeline or roadmap.",
      items: revivalItemJson,
    },
  },
  required: [
    "originallyIntended",
    "stoppedBecause",
    "mostLikelyMissingFeature",
    "architectureFrom",
    "architectureTo",
    "completenessPercent",
    "completenessFormula",
    "completenessCounts",
    "evidenceIds",
    "confidence",
    "citations",
    "evolutionSummary",
    "revivalSummary",
    "revivalPreserve",
    "revivalDiscard",
  ],
} as const;
