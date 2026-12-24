'use client';

import { useChat, type Message } from '@ai-sdk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  chatStreamEventSchema,
  type AiStudyMode,
  type ChatFeedbackRating,
  type ChatMessageRecord,
  type ChatPageContext,
  type ChatSourceCitation,
  type ChatThreadSummary
} from '@tool-school/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClientFetch, getPublicApiUrl } from '@/lib/api-client';
import {
  dispatchTutor3dFocus,
  type Tutor3dFocusDetail
} from '@/lib/tutor-3d-bridge';

interface ThreadListResponse {
  threads: ChatThreadSummary[];
  pagination: {
    limit: number;
    hasMore: boolean;
    nextCursor: string | null;
  };
}

interface ThreadDetailResponse {
  thread: ChatThreadSummary;
  messages: ChatMessageRecord[];
}

function mapRecordToAiMessage(record: ChatMessageRecord): Message {
  const safeParts = Array.isArray(record.parts)
    ? (record.parts as NonNullable<Message['parts']>)
    : undefined;

  return {
    id: record.id,
    role: record.role === 'assistant' ? 'assistant' : 'user',
    content: record.plainText,
    createdAt: new Date(record.createdAt),
    ...(safeParts && safeParts.length > 0 ? { parts: safeParts } : {})
  };
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function useTutorChat(params: {
  courseId: string;
  activeChapterId: string | null;
  studyMode: AiStudyMode;
  pageContext: ChatPageContext;
  isAuthenticated: boolean;
  hasActiveEnrollment: boolean;
  onFocus3dNode?: (detail: Tutor3dFocusDetail) => void;
}) {
  const {
    courseId,
    activeChapterId,
    studyMode,
    pageContext,
    isAuthenticated,
    hasActiveEnrollment,
    onFocus3dNode
  } = params;

  const queryClient = useQueryClient();
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [remainingMonthlyQuota, setRemainingMonthlyQuota] = useState<number | null>(null);
  const [latestSources, setLatestSources] = useState<ChatSourceCitation[]>([]);
  const [lastFocused3dNode, setLastFocused3dNode] =
    useState<Tutor3dFocusDetail | null>(null);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [latestAssistantMessageId, setLatestAssistantMessageId] = useState<
    string | null
  >(null);
  const [feedbackByMessageId, setFeedbackByMessageId] = useState<
    Record<string, { rating: ChatFeedbackRating; reason: string | null }>
  >({});
  const processedDataIndexRef = useRef(0);
  const onFocus3dNodeRef = useRef(onFocus3dNode);
  onFocus3dNodeRef.current = onFocus3dNode;
  const moduleIdRef = useRef(pageContext.moduleId ?? null);
  moduleIdRef.current = pageContext.moduleId ?? null;

  const threadsQueryKey = ['ai-threads', courseId] as const;

  const threadsQuery = useQuery({
    queryKey: threadsQueryKey,
    enabled: isAuthenticated && hasActiveEnrollment,
    queryFn: () =>
      apiClientFetch<ThreadListResponse>(
        `/api/ai/threads?courseId=${encodeURIComponent(courseId)}&limit=30`
      )
  });

  const chat = useChat({
    api: `${getPublicApiUrl()}/api/ai/tutor`,
    credentials: 'include',
    body: {
      threadId: activeThreadId ?? undefined,
      courseId,
      chapterId: activeChapterId,
      studyMode,
      pageContext
    },
    onResponse: (response) => {
      const threadIdHeader = response.headers.get('X-Thread-Id');
      if (threadIdHeader) {
        setActiveThreadId(threadIdHeader);
      }
      const quotaHeader = response.headers.get('X-Quota-Remaining');
      if (quotaHeader !== null) {
        const parsed = Number(quotaHeader);
        if (Number.isFinite(parsed) && parsed >= 0) {
          setRemainingMonthlyQuota(parsed);
        }
      }
    },
    onFinish: () => {
      void queryClient.invalidateQueries({ queryKey: threadsQueryKey });
    }
  });

  const { setMessages, setData } = chat;

  useEffect(() => {
    const streamData = chat.data;
    if (!Array.isArray(streamData) || streamData.length === 0) {
      return;
    }
    if (streamData.length < processedDataIndexRef.current) {
      processedDataIndexRef.current = 0;
    }

    for (let i = processedDataIndexRef.current; i < streamData.length; i += 1) {
      const raw = streamData[i];
      if (!isRecordObject(raw) || typeof raw.type !== 'string') {
        continue;
      }
      const parsedEvent = chatStreamEventSchema.safeParse(raw);
      if (!parsedEvent.success) {
        continue;
      }
      const event = parsedEvent.data;
      if (event.type === 'thread-meta') {
        setActiveThreadId(event.threadId);
        setLatestAssistantMessageId(event.messageId);
        setRemainingMonthlyQuota(event.remainingMonthlyQuota);
      } else if (event.type === 'sources') {
        setLatestSources(event.sources);
      } else if (event.type === '3d-focus') {
        const detail: Tutor3dFocusDetail = {
          nodeId: event.nodeId,
          reason: event.reason,
          moduleId: moduleIdRef.current
        };
        setLastFocused3dNode(detail);
        dispatchTutor3dFocus(detail);
        onFocus3dNodeRef.current?.(detail);
      }
    }

    processedDataIndexRef.current = streamData.length;
  }, [chat.data]);

  const startNewThread = useCallback(() => {
    setActiveThreadId(null);
    setLatestAssistantMessageId(null);
    setFeedbackByMessageId({});
    setMessages([]);
    setData([]);
    processedDataIndexRef.current = 0;
    setLatestSources([]);
    setLastFocused3dNode(null);
    setThreadError(null);
  }, [setData, setMessages]);

  useEffect(() => {
    startNewThread();
  }, [courseId, startNewThread]);

  const selectThread = useCallback(
    async (threadId: string) => {
      setIsLoadingMessages(true);
      setThreadError(null);
      try {
        const detail = await apiClientFetch<ThreadDetailResponse>(
          `/api/ai/threads/${encodeURIComponent(threadId)}`
        );
        const mapped = detail.messages
          .filter((item) => item.role === 'user' || item.role === 'assistant')
          .map(mapRecordToAiMessage);
        const hydratedFeedback: Record<
          string,
          { rating: ChatFeedbackRating; reason: string | null }
        > = {};
        for (const item of detail.messages) {
          if (item.feedbackRating) {
            hydratedFeedback[item.id] = {
              rating: item.feedbackRating,
              reason: item.feedbackReason
            };
          }
        }
        setActiveThreadId(detail.thread.id);
        setLatestAssistantMessageId(null);
        setFeedbackByMessageId(hydratedFeedback);
        setMessages(mapped);
        setData([]);
        processedDataIndexRef.current = 0;
        setLatestSources([]);
        setLastFocused3dNode(null);
      } catch (error) {
        setThreadError(
          error instanceof Error ? error.message : 'Unable to load conversation.'
        );
      } finally {
        setIsLoadingMessages(false);
      }
    },
    [setData, setMessages]
  );

  const renameMutation = useMutation({
    mutationFn: ({ threadId, title }: { threadId: string; title: string }) =>
      apiClientFetch<{ thread: ChatThreadSummary }>(
        `/api/ai/threads/${encodeURIComponent(threadId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ title })
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: threadsQueryKey });
    },
    onError: (error) => {
      setThreadError(
        error instanceof Error ? error.message : 'Unable to rename conversation.'
      );
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (threadId: string) =>
      apiClientFetch<{ deletedThreadId: string }>(
        `/api/ai/threads/${encodeURIComponent(threadId)}`,
        {
          method: 'DELETE'
        }
      ),
    onSuccess: (_result, deletedId) => {
      if (activeThreadId === deletedId) {
        startNewThread();
      }
      void queryClient.invalidateQueries({ queryKey: threadsQueryKey });
    },
    onError: (error) => {
      setThreadError(
        error instanceof Error ? error.message : 'Unable to delete conversation.'
      );
    }
  });

  const feedbackMutation = useMutation({
    mutationFn: ({
      messageId,
      rating,
      reason
    }: {
      messageId: string;
      rating: ChatFeedbackRating;
      reason?: string;
    }) =>
      apiClientFetch<{
        messageId: string;
        feedbackRating: ChatFeedbackRating;
        feedbackReason: string | null;
      }>(`/api/ai/messages/${encodeURIComponent(messageId)}/feedback`, {
        method: 'POST',
        body: JSON.stringify({
          rating,
          ...(reason ? { reason } : {})
        })
      }),
    onSuccess: (result) => {
      setFeedbackByMessageId((prev) => ({
        ...prev,
        [result.messageId]: {
          rating: result.feedbackRating,
          reason: result.feedbackReason
        }
      }));
    },
    onError: (error) => {
      setThreadError(
        error instanceof Error ? error.message : 'Unable to save feedback.'
      );
    }
  });

  return {
    ...chat,
    threads: threadsQuery.data?.threads ?? [],
    isLoadingThreads: threadsQuery.isLoading,
    activeThreadId,
    latestAssistantMessageId,
    feedbackByMessageId,
    remainingMonthlyQuota,
    latestSources,
    lastFocused3dNode,
    isLoadingMessages,
    threadError,
    isMutatingThread: renameMutation.isPending || deleteMutation.isPending,
    isSubmittingFeedback: feedbackMutation.isPending,
    selectThread,
    startNewThread,
    renameThread: (threadId: string, title: string) =>
      renameMutation.mutateAsync({ threadId, title }),
    deleteThread: (threadId: string) => deleteMutation.mutateAsync(threadId),
    submitFeedback: (messageId: string, rating: ChatFeedbackRating, reason?: string) =>
      feedbackMutation.mutateAsync({ messageId, rating, reason })
  };
}
