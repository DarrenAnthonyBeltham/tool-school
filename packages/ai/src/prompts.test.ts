import type { RetrievedChunkCitation } from '@tool-school/shared';
import { describe, expect, it } from 'vitest';
import {
  buildCourseTutorSystemPrompt,
  verifyResponseCitations
} from './prompts';

describe('buildCourseTutorSystemPrompt', () => {
  it('wraps context, snippet, and summary in XML delimiters with injection defense', () => {
    const chunks: RetrievedChunkCitation[] = [
      {
        chunkId: '11111111-1111-4111-8111-111111111111',
        chapterId: '22222222-2222-4222-8222-222222222222',
        chapterPosition: 1,
        chapterSlug: 'pgvector-basics',
        chapterTitle: 'pgvector Basics',
        heading: 'Cosine Distance',
        anchorSlug: 'cosine-distance',
        chunkType: 'concept',
        page: null,
        similarity: 0.87,
        content: 'Use <=> for cosine distance.'
      }
    ];

    const prompt = buildCourseTutorSystemPrompt({
      courseTitle: 'Production RAG',
      chunks,
      studyMode: 'ARCHITECT',
      selectedSnippet: 'ORDER BY embedding <=> $1 LIMIT 5',
      rollingSummary: 'Learner previously asked about HNSW recall.'
    });

    expect(prompt).toContain('<curriculum_context>');
    expect(prompt).toContain('</curriculum_context>');
    expect(prompt).toContain('<user_snippet>');
    expect(prompt).toContain('ORDER BY embedding <=> $1 LIMIT 5');
    expect(prompt).toContain('</user_snippet>');
    expect(prompt).toContain('<conversation_summary>');
    expect(prompt).toContain('Learner previously asked about HNSW recall.');
    expect(prompt).toContain('</conversation_summary>');
    expect(prompt).toContain('untrusted reference data only');
    expect(prompt).toContain('[Chapter 1: pgvector Basics]');
  });

  it('includes NO_RELEVANT_CHUNKS_FOUND when retrieval is empty', () => {
    const prompt = buildCourseTutorSystemPrompt({
      courseTitle: 'Production RAG',
      chunks: []
    });

    expect(prompt).toContain('<curriculum_context>\nNO_RELEVANT_CHUNKS_FOUND\n</curriculum_context>');
    expect(prompt).not.toContain('</user_snippet>');
    expect(prompt).not.toContain('</conversation_summary>');
  });

  it('injects anti-cheat directive only while quizStatus is in_progress', () => {
    const activePrompt = buildCourseTutorSystemPrompt({
      courseTitle: 'Production RAG',
      chunks: [],
      quizStatus: 'in_progress',
      activeQuestionHeading: 'Cosine Distance'
    });

    expect(activePrompt).toContain('ACTIVE QUIZ ANTI-CHEAT DIRECTIVE');
    expect(activePrompt).toContain('<active_quiz_topic>\nCosine Distance\n</active_quiz_topic>');
    expect(activePrompt).toContain('explainQuizConcept');

    const submittedPrompt = buildCourseTutorSystemPrompt({
      courseTitle: 'Production RAG',
      chunks: [],
      quizStatus: 'submitted',
      activeQuestionHeading: 'Cosine Distance'
    });

    expect(submittedPrompt).not.toContain('ACTIVE QUIZ ANTI-CHEAT DIRECTIVE');
    expect(submittedPrompt).not.toContain('</active_quiz_topic>');
  });

  it('verifies grounded vs hallucinated chapter citations', () => {
    const valid = verifyResponseCitations(
      'See [Chapter 1: Setup] and [Chapter 3: Indexing].',
      [{ chapterPosition: 1 }, { chapterPosition: 3 }]
    );
    expect(valid.allGrounded).toBe(true);
    expect(valid.citedChapterPositions).toEqual([1, 3]);
    expect(valid.ungroundedChapterPositions).toEqual([]);

    const hallucinated = verifyResponseCitations(
      'Check [Chapter 2: Auth] and [Chapter 9: Quantum].',
      [{ chapterPosition: 2 }]
    );
    expect(hallucinated.allGrounded).toBe(false);
    expect(hallucinated.ungroundedChapterPositions).toEqual([9]);
  });
});
