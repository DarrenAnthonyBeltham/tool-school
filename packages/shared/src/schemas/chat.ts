import { z } from 'zod';
import {
  aiStudyModeSchema,
  chatFeedbackRatingSchema,
  chatMessageRoleSchema,
  chatPageModeSchema,
  chatQuizStatusSchema,
  planTierSchema,
  quizDifficultySchema
} from '../enums';

export const chatPageContextSchema = z.object({
  mode: chatPageModeSchema.default('chapter'),
  courseId: z.string().uuid().optional(),
  chapterId: z.string().uuid().nullable().optional(),
  chapterSlug: z.string().max(120).optional(),
  currentHeadingId: z.string().max(160).optional(),
  labId: z.string().uuid().optional(),
  quizDifficulty: quizDifficultySchema.optional(),
  activeQuestionHeading: z.string().max(200).optional(),
  quizStatus: chatQuizStatusSchema.optional(),
  selectedSnippet: z.string().max(1500).optional(),
  moduleId: z.string().max(120).optional(),
  activeNodeId: z.string().max(120).optional(),
  visibleNodeIds: z.array(z.string().min(1).max(120)).max(50).optional()
});

export type ChatPageContext = z.infer<typeof chatPageContextSchema>;

export const listChatThreadsQuerySchema = z.object({
  courseId: z.string().uuid().optional(),
  chapterId: z.string().uuid().optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional()
    .default('false'),
  cursor: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});

export type ListChatThreadsQuery = z.infer<typeof listChatThreadsQuerySchema>;

export const updateChatThreadSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    isArchived: z.boolean().optional()
  })
  .refine((payload) => Object.keys(payload).length > 0, {
    message: 'At least one field must be provided for update'
  });

export type UpdateChatThreadInput = z.infer<typeof updateChatThreadSchema>;

export const chatMessageFeedbackSchema = z.object({
  rating: chatFeedbackRatingSchema,
  reason: z.string().trim().max(500).optional()
});

export type ChatMessageFeedbackInput = z.infer<typeof chatMessageFeedbackSchema>;

export const adminRagReindexSchema = z.object({
  courseId: z.string().uuid().optional(),
  chapterId: z.string().uuid().optional(),
  force: z.boolean().optional().default(false)
});

export type AdminRagReindexInput = z.infer<typeof adminRagReindexSchema>;

export const chatThreadSummarySchema = z.object({
  id: z.string().uuid(),
  courseId: z.string().uuid().nullable(),
  chapterId: z.string().uuid().nullable(),
  studyMode: aiStudyModeSchema,
  title: z.string(),
  messageCount: z.number().int().min(0),
  isArchived: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export type ChatThreadSummary = z.infer<typeof chatThreadSummarySchema>;

export const chatMessageRecordSchema = z.object({
  id: z.string().uuid(),
  threadId: z.string().uuid(),
  role: chatMessageRoleSchema,
  parts: z.array(z.unknown()),
  plainText: z.string(),
  pageContext: chatPageContextSchema.nullable(),
  modelId: z.string().nullable(),
  feedbackRating: chatFeedbackRatingSchema.nullable(),
  feedbackReason: z.string().nullable(),
  createdAt: z.string().datetime()
});

export type ChatMessageRecord = z.infer<typeof chatMessageRecordSchema>;

export const chatSourceCitationSchema = z.object({
  index: z.number().int().min(1),
  chunkId: z.string().uuid(),
  chapterId: z.string().uuid(),
  chapterPosition: z.number().int().min(1),
  chapterSlug: z.string(),
  chapterTitle: z.string(),
  heading: z.string().nullable(),
  anchorSlug: z.string().nullable(),
  url: z.string()
});

export type ChatSourceCitation = z.infer<typeof chatSourceCitationSchema>;

export const chatThreadMetaEventSchema = z.object({
  type: z.literal('thread-meta'),
  threadId: z.string().uuid(),
  messageId: z.string().uuid(),
  remainingMonthlyQuota: z.number().int().min(0),
  planTier: planTierSchema
});

export type ChatThreadMetaEvent = z.infer<typeof chatThreadMetaEventSchema>;

export const chatSourcesEventSchema = z.object({
  type: z.literal('sources'),
  sources: z.array(chatSourceCitationSchema)
});

export type ChatSourcesEvent = z.infer<typeof chatSourcesEventSchema>;

export const chat3dFocusEventSchema = z.object({
  type: z.literal('3d-focus'),
  nodeId: z.string().min(1).max(120),
  reason: z.string().max(300).optional()
});

export type Chat3dFocusEvent = z.infer<typeof chat3dFocusEventSchema>;

export const chatStreamEventSchema = z.discriminatedUnion('type', [
  chatThreadMetaEventSchema,
  chatSourcesEventSchema,
  chat3dFocusEventSchema
]);

export type ChatStreamEvent = z.infer<typeof chatStreamEventSchema>;

export const practiceChallengeSchema = z.object({
  title: z.string().min(5).max(160),
  difficulty: quizDifficultySchema,
  targetChapterTitle: z.string().min(1),
  scenario: z.string().min(20),
  prompt: z.string().min(15),
  starterHints: z.array(z.string().min(5)).min(1).max(3),
  evaluationRubric: z.array(z.string().min(10)).min(2).max(5)
});

export type PracticeChallenge = z.infer<typeof practiceChallengeSchema>;
