import type { Database } from '@tool-school/db';
import { practiceChallengeSchema, type ChatStreamEvent } from '@tool-school/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  executeExplainQuizConcept,
  executeGeneratePracticeChallenge,
  executeHighlight3DNode,
  executeSearchCurriculum,
  MODULE_3D_NODE_WHITELIST,
  resolveAllowed3dNodes
} from './tools';

function createMockDb(options: {
  chapters?: Array<{ id: string; position: number; title: string; slug: string }>;
  progress?: Array<{ chapterId: string; isCompleted: boolean; quizScore: number | null }>;
  vectorRows?: Array<Record<string, unknown>>;
}): Database {
  const chapterRows = options.chapters ?? [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      position: 1,
      title: 'Why pgvector Beats Separate Vector Stores',
      slug: 'why-pgvector'
    }
  ];
  const progressRows = options.progress ?? [
    {
      chapterId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      isCompleted: true,
      quizScore: 60
    }
  ];
  const vectorRows = options.vectorRows ?? [
    {
      chunk_id: '11111111-1111-4111-8111-111111111111',
      chapter_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      chapter_position: 1,
      chapter_slug: 'why-pgvector',
      chapter_title: 'Why pgvector Beats Separate Vector Stores',
      content: 'Use cosine distance with HNSW indexing for low-latency retrieval.',
      metadata_json: {
        chapterTitle: 'Why pgvector Beats Separate Vector Stores',
        heading: 'Cosine Distance',
        anchorSlug: 'cosine-distance',
        chunkType: 'concept',
        page: null
      },
      similarity: 0.91
    }
  ];

  let selectCall = 0;
  return {
    select: () => {
      const idx = selectCall;
      selectCall += 1;
      if (idx % 2 === 0) {
        return {
          from: () => ({
            where: () => ({
              orderBy: async () => chapterRows
            })
          })
        };
      }
      return {
        from: () => ({
          innerJoin: () => ({
            where: async () => progressRows
          })
        })
      };
    },
    execute: vi.fn(async () => ({ rows: vectorRows }))
  } as unknown as Database;
}

describe('highlight3DNode tool', () => {
  it('rejects when no 3D module is active or nodeId is outside whitelist', () => {
    const emit = vi.fn<(event: ChatStreamEvent) => void>();

    const noModule = executeHighlight3DNode(
      { onEmitStreamEvent: emit },
      { nodeId: 'redis-cache', reason: 'Inspect cache layer' }
    );
    expect(noModule.highlighted).toBe(false);
    expect(emit).not.toHaveBeenCalled();

    const invalidNode = executeHighlight3DNode(
      { moduleId: 'rag-pipeline', onEmitStreamEvent: emit },
      { nodeId: 'unknown-service', reason: 'Inspect unknown service' }
    );
    expect(invalidNode.highlighted).toBe(false);
    expect(invalidNode.allowedNodeIds).toEqual(MODULE_3D_NODE_WHITELIST['rag-pipeline']);
    expect(emit).not.toHaveBeenCalled();
  });

  it('emits 3d-focus event for whitelisted nodes from module or visibleNodeIds', () => {
    const emit = vi.fn<(event: ChatStreamEvent) => void>();

    const moduleResult = executeHighlight3DNode(
      { moduleId: 'rag-pipeline', onEmitStreamEvent: emit },
      { nodeId: 'pgvector-db', reason: 'Show vector store' }
    );
    expect(moduleResult).toEqual({
      highlighted: true,
      nodeId: 'pgvector-db',
      reason: 'Show vector store'
    });
    expect(emit).toHaveBeenCalledWith({
      type: '3d-focus',
      nodeId: 'pgvector-db',
      reason: 'Show vector store'
    });

    const customAllowed = resolveAllowed3dNodes('custom', ['node-a', 'node-a', ' node-b ']);
    expect(customAllowed).toEqual(['node-a', 'node-b']);

    const visibleResult = executeHighlight3DNode(
      { moduleId: 'rag-pipeline', allowed3dNodeIds: ['custom-node'], onEmitStreamEvent: emit },
      { nodeId: 'custom-node', reason: 'Inspect visible node' }
    );
    expect(visibleResult.highlighted).toBe(true);
  });
});

describe('explainQuizConcept tool', () => {
  it('enforces anti-cheat guidance when quizStatus is in_progress without leaking solutions', async () => {
    const db = createMockDb({});

    const activeResult = await executeExplainQuizConcept(
      {
        db,
        userId: '99999999-9999-4999-8999-999999999999',
        courseId: '88888888-8888-4888-8888-888888888888',
        quizStatus: 'in_progress',
        activeQuestionHeading: 'Cosine Distance'
      },
      { conceptQuery: 'cosine distance HNSW' }
    );

    expect(activeResult.antiCheatActive).toBe(true);
    expect(activeResult.activeQuestionHeading).toBe('Cosine Distance');
    expect(activeResult.guidanceConstraint).toContain('ACTIVE_QUIZ_NO_SPOILERS');
    const serialized = JSON.stringify(activeResult);
    expect(serialized).not.toContain('correctOptionIndex');
    expect(serialized).not.toContain('correctAnswer');
    expect(serialized).not.toContain('solutionExplanation');

    const submittedResult = await executeExplainQuizConcept(
      {
        db,
        userId: '99999999-9999-4999-8999-999999999999',
        courseId: '88888888-8888-4888-8888-888888888888',
        quizStatus: 'submitted',
        activeQuestionHeading: 'Cosine Distance'
      },
      { conceptQuery: 'cosine distance HNSW' }
    );

    expect(submittedResult.antiCheatActive).toBe(false);
    expect(submittedResult.guidanceConstraint).toBeNull();
  });

  it('treats an empty chapterId string as unset instead of failing validation', async () => {
    const db = createMockDb({});
    const result = await executeExplainQuizConcept(
      {
        db,
        userId: '99999999-9999-4999-8999-999999999999',
        courseId: '88888888-8888-4888-8888-888888888888',
        activeChapterId: '77777777-7777-4777-8777-777777777777'
      },
      { conceptQuery: 'chunking strategies', chapterId: '' }
    );

    expect(result.antiCheatActive).toBe(false);
  });
});

describe('generatePracticeChallenge tool', () => {
  it('gates FREE tier, gates INTERVIEW difficulty on PRO, and blocks during active quizzes', async () => {
    const db = createMockDb({});
    const base = {
      db,
      userId: '99999999-9999-4999-8999-999999999999',
      courseId: '88888888-8888-4888-8888-888888888888'
    };

    const freeResult = await executeGeneratePracticeChallenge(
      { ...base, planTier: 'FREE' },
      { topic: 'HNSW recall' }
    );
    expect(freeResult.locked).toBe(true);
    if (freeResult.locked) {
      expect(freeResult.requiredPlan).toBe('PRO');
    }

    const proInterviewResult = await executeGeneratePracticeChallenge(
      { ...base, planTier: 'PRO' },
      { topic: 'HNSW recall', difficulty: 'INTERVIEW' }
    );
    expect(proInterviewResult.locked).toBe(true);
    if (proInterviewResult.locked) {
      expect(proInterviewResult.requiredPlan).toBe('MAX');
    }

    const activeQuizResult = await executeGeneratePracticeChallenge(
      { ...base, planTier: 'PRO', quizStatus: 'in_progress' },
      { topic: 'HNSW recall', difficulty: 'APPLIED' }
    );
    expect(activeQuizResult.locked).toBe(false);
    if (!activeQuizResult.locked) {
      expect(activeQuizResult.blocked).toBe(true);
    }

    const proAllowed = await executeGeneratePracticeChallenge(
      { ...base, planTier: 'PRO', quizStatus: 'submitted' },
      { topic: 'HNSW recall', difficulty: 'APPLIED' }
    );
    expect(proAllowed.locked).toBe(false);
    if (!proAllowed.locked && !proAllowed.blocked) {
      expect(() => practiceChallengeSchema.parse(proAllowed.challenge)).not.toThrow();
      expect(proAllowed.challenge.difficulty).toBe('APPLIED');
    }
  });
});

describe('searchCurriculum tool', () => {
  it('clamps requested topK to ragTopK and returns grounded excerpts', async () => {
    const vectorRows = Array.from({ length: 6 }, (_, index) => ({
      chunk_id: `11111111-1111-4111-8111-11111111111${index}`,
      chapter_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      chapter_position: 1,
      chapter_slug: 'why-pgvector',
      chapter_title: 'Why pgvector',
      content: `Excerpt ${index}`,
      metadata_json: {
        chapterTitle: 'Why pgvector',
        heading: `Section ${index}`,
        anchorSlug: `section-${index}`,
        chunkType: 'concept',
        page: null
      },
      similarity: 0.9 - index * 0.05
    }));
    const db = createMockDb({ vectorRows });

    const result = await executeSearchCurriculum(
      {
        db,
        userId: '99999999-9999-4999-8999-999999999999',
        courseId: '88888888-8888-4888-8888-888888888888',
        ragTopK: 2
      },
      { query: 'pgvector', topK: 10 }
    );

    expect(result.courseId).toBe('88888888-8888-4888-8888-888888888888');
    expect(result.count).toBe(2);
    expect(result.results).toHaveLength(2);
  });
});
