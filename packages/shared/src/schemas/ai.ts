import { z } from 'zod';
import { aiStudyModeSchema, quizDifficultySchema } from '../enums';

export const aiChatMessageSchema = z.object({
  id: z.string().optional(),
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(8000)
});

export type AiChatMessage = z.infer<typeof aiChatMessageSchema>;

export const aiTutorRequestSchema = z.object({
  courseId: z.string().uuid(),
  chapterId: z.string().uuid().nullable().optional(),
  studyMode: aiStudyModeSchema.optional().default('STANDARD'),
  messages: z.array(aiChatMessageSchema).min(1).max(30)
});

export type AiTutorRequest = z.infer<typeof aiTutorRequestSchema>;

export const autoQuizRequestSchema = z.object({
  courseId: z.string().uuid(),
  chapterId: z.string().uuid(),
  difficulty: quizDifficultySchema.optional().default('STANDARD')
});

export type AutoQuizRequest = z.infer<typeof autoQuizRequestSchema>;

export const chapterSummaryRequestSchema = z.object({
  courseId: z.string().uuid(),
  chapterId: z.string().uuid()
});

export type ChapterSummaryRequest = z.infer<typeof chapterSummaryRequestSchema>;

export const chapterSummaryPayloadSchema = z.object({
  chapterTitle: z.string().min(1),
  tldr: z.string().min(20),
  keyTakeaways: z.array(z.string().min(10)).min(3).max(6),
  mentalModels: z.array(z.string().min(10)).min(2).max(4),
  productionGotchas: z.array(z.string().min(10)).min(2).max(4),
  reviewQuestions: z.array(z.string().min(10)).min(2).max(4)
});

export type ChapterSummaryPayload = z.infer<typeof chapterSummaryPayloadSchema>;

export const quizQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(10),
  options: z.array(z.string().min(1)).length(4),
  correctOptionIndex: z.number().int().min(0).max(3),
  explanation: z.string().min(10),
  citationHeading: z.string().min(1)
});

export type QuizQuestion = z.infer<typeof quizQuestionSchema>;

export const autoQuizSchema = z.object({
  chapterTitle: z.string().min(1),
  questions: z.array(quizQuestionSchema).length(5)
});

export type AutoQuizPayload = z.infer<typeof autoQuizSchema>;

export const retrievedChunkCitationSchema = z.object({
  chunkId: z.string().uuid(),
  chapterId: z.string().uuid(),
  chapterPosition: z.number().int().min(1),
  chapterSlug: z.string(),
  chapterTitle: z.string(),
  heading: z.string().nullable(),
  page: z.number().int().nullable(),
  similarity: z.number(),
  content: z.string()
});

export type RetrievedChunkCitation = z.infer<typeof retrievedChunkCitationSchema>;
