import type {
  AiChatMessage,
  ChatSourceCitation,
  RetrievedChunkCitation
} from '@tool-school/shared';
import { describe, expect, it } from 'vitest';
import {
  buildAssistantMessageParts,
  buildSourceCitations,
  deriveInitialThreadTitle,
  getTierChatLimits,
  resolveRegenerateAction,
  sliceMessagesForContextWindow
} from './chat-service';

describe('chat-service helpers', () => {
  it('returns expected chat limits per plan tier', () => {
    expect(getTierChatLimits('FREE')).toEqual({
      maxContextMessages: 8,
      maxOutputTokens: 800,
      retentionDays: 14
    });
    expect(getTierChatLimits('PRO')).toEqual({
      maxContextMessages: 16,
      maxOutputTokens: 1536,
      retentionDays: null
    });
    expect(getTierChatLimits('MAX')).toEqual({
      maxContextMessages: 24,
      maxOutputTokens: 2560,
      retentionDays: null
    });
  });

  it('derives clean initial thread titles', () => {
    expect(deriveInitialThreadTitle('   \n  ')).toBe('New Conversation');
    expect(deriveInitialThreadTitle('  How   does pgvector\nHNSW work?  ')).toBe(
      'How does pgvector HNSW work?'
    );
    const longPrompt = 'a'.repeat(100);
    const derived = deriveInitialThreadTitle(longPrompt);
    expect(derived.length).toBeLessThanOrEqual(72);
    expect(derived.endsWith('...')).toBe(true);
  });

  it('slices message history according to tier context window', () => {
    const messages: AiChatMessage[] = Array.from({ length: 30 }, (_, index) => ({
      role: index % 2 === 0 ? 'user' : 'assistant',
      content: `msg-${index + 1}`
    }));

    expect(sliceMessagesForContextWindow(messages, 'FREE')).toHaveLength(8);
    expect(sliceMessagesForContextWindow(messages, 'FREE')[0]?.content).toBe('msg-23');
    expect(sliceMessagesForContextWindow(messages, 'PRO')).toHaveLength(16);
    expect(sliceMessagesForContextWindow(messages, 'MAX')).toHaveLength(24);
  });

  it('pairs tool calls with results and appends text parts', () => {
    const parts = buildAssistantMessageParts({
      text: 'You completed 2 chapters.',
      steps: [
        {
          toolCalls: [
            { toolCallId: 'call-1', toolName: 'getStudentProgress', args: {} },
            { toolCallId: 'call-2', toolName: 'getChapterOutline', args: {} }
          ],
          toolResults: [
            {
              toolCallId: 'call-1',
              toolName: 'getStudentProgress',
              result: { completedCount: 2 }
            }
          ]
        }
      ]
    });

    expect(parts).toEqual([
      {
        type: 'tool-invocation',
        toolInvocation: {
          state: 'result',
          toolCallId: 'call-1',
          toolName: 'getStudentProgress',
          args: {},
          result: { completedCount: 2 }
        }
      },
      {
        type: 'tool-invocation',
        toolInvocation: {
          state: 'call',
          toolCallId: 'call-2',
          toolName: 'getChapterOutline',
          args: {}
        }
      },
      {
        type: 'text',
        text: 'You completed 2 chapters.'
      }
    ]);
  });

  it('builds 1-indexed citation URLs matching chapter routes', () => {
    const chunks: RetrievedChunkCitation[] = [
      {
        chunkId: '11111111-1111-4111-8111-111111111111',
        chapterId: '22222222-2222-4222-8222-222222222222',
        chapterPosition: 1,
        chapterSlug: 'intro-pgvector',
        chapterTitle: 'Intro to pgvector',
        heading: 'HNSW Indexes',
        page: null,
        similarity: 0.88,
        content: 'HNSW content'
      }
    ];

    expect(buildSourceCitations('applied-rag', chunks)).toEqual([
      {
        index: 1,
        chunkId: '11111111-1111-4111-8111-111111111111',
        chapterId: '22222222-2222-4222-8222-222222222222',
        chapterPosition: 1,
        chapterSlug: 'intro-pgvector',
        chapterTitle: 'Intro to pgvector',
        heading: 'HNSW Indexes',
        anchorSlug: null,
        url: '/learn/applied-rag/intro-pgvector'
      }
    ]);
  });

  it('persists sources and grounding metadata in assistant message parts', () => {
    const sources: ChatSourceCitation[] = [
      {
        index: 1,
        chunkId: '11111111-1111-4111-8111-111111111111',
        chapterId: '22222222-2222-4222-8222-222222222222',
        chapterPosition: 1,
        chapterSlug: 'intro-pgvector',
        chapterTitle: 'Intro to pgvector',
        heading: 'HNSW Indexes',
        anchorSlug: 'hnsw-indexes',
        url: '/learn/applied-rag/intro-pgvector#hnsw-indexes'
      }
    ];
    const grounding = {
      allGrounded: true,
      citedChapterPositions: [1],
      ungroundedChapterPositions: []
    };

    const parts = buildAssistantMessageParts({
      text: 'HNSW builds a multi-layer graph [Chapter 1: Intro to pgvector].',
      sources,
      grounding
    });

    expect(parts).toEqual([
      {
        type: 'text',
        text: 'HNSW builds a multi-layer graph [Chapter 1: Intro to pgvector].'
      },
      {
        type: 'sources',
        sources
      },
      {
        type: 'grounding',
        allGrounded: true,
        citedChapterPositions: [1],
        ungroundedChapterPositions: []
      }
    ]);
  });

  it('omits sources part when sources array is empty while still persisting grounding', () => {
    const parts = buildAssistantMessageParts({
      text: 'That topic is outside this course.',
      sources: [],
      grounding: {
        allGrounded: false,
        citedChapterPositions: [9],
        ungroundedChapterPositions: [9]
      }
    });

    expect(parts).toEqual([
      {
        type: 'text',
        text: 'That topic is outside this course.'
      },
      {
        type: 'grounding',
        allGrounded: false,
        citedChapterPositions: [9],
        ungroundedChapterPositions: [9]
      }
    ]);
  });

  it('detects regenerate turns to prevent duplicate user messages', () => {
    // Case 1: Regenerating an existing answered prompt ([assistant, matching user] in desc order)
    expect(
      resolveRegenerateAction(
        [
          { id: 'asst-1', role: 'assistant', plainText: 'Previous answer' },
          { id: 'user-1', role: 'user', plainText: '  Explain HNSW recall  ' }
        ],
        'Explain HNSW recall'
      )
    ).toEqual({
      isRegenerate: true,
      reuseUserMessageId: 'user-1',
      supersededAssistantMessageId: 'asst-1',
      messageCountDelta: 0
    });

    // Case 2: Retrying when only the trailing user message was persisted
    expect(
      resolveRegenerateAction(
        [{ id: 'user-2', role: 'user', plainText: 'Explain HNSW recall' }],
        '  Explain HNSW recall '
      )
    ).toEqual({
      isRegenerate: true,
      reuseUserMessageId: 'user-2',
      supersededAssistantMessageId: null,
      messageCountDelta: 1
    });

    // Case 3: Normal new prompt after an answered turn
    expect(
      resolveRegenerateAction(
        [
          { id: 'asst-1', role: 'assistant', plainText: 'Previous answer' },
          { id: 'user-1', role: 'user', plainText: 'Explain HNSW recall' }
        ],
        'What about IVFFlat?'
      )
    ).toEqual({
      isRegenerate: false,
      reuseUserMessageId: null,
      supersededAssistantMessageId: null,
      messageCountDelta: 2
    });

    // Case 4: First message on an empty thread
    expect(resolveRegenerateAction([], 'First question')).toEqual({
      isRegenerate: false,
      reuseUserMessageId: null,
      supersededAssistantMessageId: null,
      messageCountDelta: 2
    });
  });
});
