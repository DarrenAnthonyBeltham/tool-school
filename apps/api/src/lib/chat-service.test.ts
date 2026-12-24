import type { AiChatMessage, RetrievedChunkCitation } from '@tool-school/shared';
import { describe, expect, it } from 'vitest';
import {
  buildAssistantMessageParts,
  buildSourceCitations,
  deriveInitialThreadTitle,
  getTierChatLimits,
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
});
