'use client';

import { useChat, type Message } from '@ai-sdk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  chatSourceCitationSchema,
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

export interface MessageGroundingMeta {
  allGrounded: boolean;
  citedChapterPositions: number[];
  ungroundedChapterPositions: number[];
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function extractSourcesFromParts(
  parts: unknown
): ChatSourceCitation[] | null {
  if (!Array.isArray(parts)) {
    return null;
  }
  for (const part of parts) {
    if (!isRecordObject(part) || part.type !== 'sources' || !Array.isArray(part.sources)) {
      continue;
    }
    const parsed = chatSourceCitationSchema.array().safeParse(part.sources);
    if (parsed.success && parsed.data.length > 0) {
      return parsed.data;
    }
  }
  return null;
}

export function extractGroundingFromParts(
  parts: unknown
): MessageGroundingMeta | null {
  if (!Array.isArray(parts)) {
    return null;
  }
  for (const part of parts) {
    if (
      !isRecordObject(part) ||
      part.type !== 'grounding' ||
      typeof part.allGrounded !== 'boolean' ||
      !Array.isArray(part.citedChapterPositions)
    ) {
      continue;
    }
    const citedChapterPositions = part.citedChapterPositions.filter(
      (item): item is number => typeof item === 'number' && Number.isFinite(item)
    );
    const ungroundedChapterPositions = Array.isArray(part.ungroundedChapterPositions)
      ? part.ungroundedChapterPositions.filter(
          (item): item is number => typeof item === 'number' && Number.isFinite(item)
        )
      : [];
    return {
      allGrounded: part.allGrounded,
      citedChapterPositions,
      ungroundedChapterPositions
    };
  }
  return null;
}

type UiMessagePart = NonNullable<Message['parts']>[number];

function mapRecordPartToUiPart(part: unknown): UiMessagePart | null {
  if (!isRecordObject(part) || typeof part.type !== 'string') {
    return null;
  }

  if (part.type === 'text' && typeof part.text === 'string') {
    return {
      type: 'text',
      text: part.text
    };
  }

  if (part.type === 'tool-invocation' && isRecordObject(part.toolInvocation)) {
    const inv = part.toolInvocation;
    if (
      typeof inv.toolCallId !== 'string' ||
      typeof inv.toolName !== 'string' ||
      typeof inv.state !== 'string'
    ) {
      return null;
    }
    if (inv.state === 'result') {
      return {
        type: 'tool-invocation',
        toolInvocation: {
          state: 'result',
          toolCallId: inv.toolCallId,
          toolName: inv.toolName,
          args: inv.args ?? {},
          result: inv.result
        }
      };
    }
    if (inv.state === 'call') {
      return {
        type: 'tool-invocation',
        toolInvocation: {
          state: 'call',
          toolCallId: inv.toolCallId,
          toolName: inv.toolName,
          args: inv.args ?? {}
        }
      };
    }
    if (inv.state === 'partial-call') {
      return {
        type: 'tool-invocation',
        toolInvocation: {
          state: 'partial-call',
          toolCallId: inv.toolCallId,
          toolName: inv.toolName,
          args: inv.args ?? {}
        }
      };
    }
  }

  return null;
}

function mapRecordToAiMessage(record: ChatMessageRecord): Message {
  const uiParts: UiMessagePart[] = [];
  if (Array.isArray(record.parts)) {
    for (const part of record.parts) {
      const mapped = mapRecordPartToUiPart(part);
      if (mapped) {
        uiParts.push(mapped);
      }
    }
  }

  return {
    id: record.id,
    role: record.role === 'assistant' ? 'assistant' : 'user',
    content: record.plainText,
    createdAt: new Date(record.createdAt),
    ...(uiParts.length > 0 ? { parts: uiParts } : {})
  };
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
  const [sourcesByMessageId, setSourcesByMessageId] = useState<
    Record<string, ChatSourceCitation[]>
  >({});
  const [groundingByMessageId, setGroundingByMessageId] = useState<
    Record<string, MessageGroundingMeta>
  >({});
  const [persistedIdByClientId, setPersistedIdByClientId] = useState<
    Record<string, string>
  >({});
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
  const turnMessageIdRef = useRef<string | null>(null);
  const turnSourcesRef = useRef<ChatSourceCitation[] | null>(null);
  const prevStatusRef = useRef<string>('ready');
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
    onFinish: (finishedMessage) => {
      const turnMessageId = turnMessageIdRef.current;
      const turnSources = turnSourcesRef.current;

      if (turnMessageId && !UUID_PATTERN.test(finishedMessage.id)) {
        setPersistedIdByClientId((prev) =>
          prev[finishedMessage.id] === turnMessageId
            ? prev
            : { ...prev, [finishedMessage.id]: turnMessageId }
        );
      }

      if (turnSources && turnSources.length > 0) {
        setSourcesByMessageId((prev) => {
          const next = { ...prev, [finishedMessage.id]: turnSources };
          if (turnMessageId) {
            next[turnMessageId] = turnSources;
          }
          return next;
        });
      }

      void queryClient.invalidateQueries({ queryKey: threadsQueryKey });
    }
  });

  const { setMessages, setData } = chat;

  useEffect(() => {
    if (prevStatusRef.current !== 'submitted' && chat.status === 'submitted') {
      turnMessageIdRef.current = null;
      turnSourcesRef.current = null;
      setLatestAssistantMessageId(null);
      setLatestSources([]);
      setLastFocused3dNode(null);
    }
    prevStatusRef.current = chat.status;
  }, [chat.status]);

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
        turnMessageIdRef.current = event.messageId;
        setLatestAssistantMessageId(event.messageId);
        setRemainingMonthlyQuota(event.remainingMonthlyQuota);
        const existingTurnSources = turnSourcesRef.current;
        if (existingTurnSources && existingTurnSources.length > 0) {
          setSourcesByMessageId((prev) => ({
            ...prev,
            [event.messageId]: existingTurnSources
          }));
        }
      } else if (event.type === 'sources') {
        turnSourcesRef.current = event.sources;
        setLatestSources(event.sources);
        const currentTurnMessageId = turnMessageIdRef.current;
        if (currentTurnMessageId && event.sources.length > 0) {
          setSourcesByMessageId((prev) => ({
            ...prev,
            [currentTurnMessageId]: event.sources
          }));
        }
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

  useEffect(() => {
    const lastMessage = chat.messages[chat.messages.length - 1];
    if (!lastMessage || lastMessage.role !== 'assistant') {
      return;
    }
    if (latestAssistantMessageId && !UUID_PATTERN.test(lastMessage.id)) {
      setPersistedIdByClientId((prev) =>
        prev[lastMessage.id] === latestAssistantMessageId
          ? prev
          : { ...prev, [lastMessage.id]: latestAssistantMessageId }
      );
    }
    if (latestSources.length > 0) {
      setSourcesByMessageId((prev) => {
        const alreadySameClient = prev[lastMessage.id] === latestSources;
        const alreadySamePersisted =
          !latestAssistantMessageId ||
          prev[latestAssistantMessageId] === latestSources;
        if (alreadySameClient && alreadySamePersisted) {
          return prev;
        }
        const next = { ...prev, [lastMessage.id]: latestSources };
        if (latestAssistantMessageId) {
          next[latestAssistantMessageId] = latestSources;
        }
        return next;
      });
    }
  }, [chat.messages, latestAssistantMessageId, latestSources]);

  const startNewThread = useCallback(() => {
    setActiveThreadId(null);
    setLatestAssistantMessageId(null);
    setFeedbackByMessageId({});
    setSourcesByMessageId({});
    setGroundingByMessageId({});
    setPersistedIdByClientId({});
    setMessages([]);
    setData([]);
    processedDataIndexRef.current = 0;
    turnMessageIdRef.current = null;
    turnSourcesRef.current = null;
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
        const visibleRecords = detail.messages.filter(
          (item) => item.role === 'user' || item.role === 'assistant'
        );
        const mapped = visibleRecords.map(mapRecordToAiMessage);
        const hydratedFeedback: Record<
          string,
          { rating: ChatFeedbackRating; reason: string | null }
        > = {};
        const hydratedSources: Record<string, ChatSourceCitation[]> = {};
        const hydratedGrounding: Record<string, MessageGroundingMeta> = {};

        for (const item of detail.messages) {
          if (item.feedbackRating) {
            hydratedFeedback[item.id] = {
              rating: item.feedbackRating,
              reason: item.feedbackReason
            };
          }
          const persistedSources = extractSourcesFromParts(item.parts);
          if (persistedSources) {
            hydratedSources[item.id] = persistedSources;
          }
          const persistedGrounding = extractGroundingFromParts(item.parts);
          if (persistedGrounding) {
            hydratedGrounding[item.id] = persistedGrounding;
          }
        }

        setActiveThreadId(detail.thread.id);
        setLatestAssistantMessageId(null);
        setFeedbackByMessageId(hydratedFeedback);
        setSourcesByMessageId(hydratedSources);
        setGroundingByMessageId(hydratedGrounding);
        setPersistedIdByClientId({});
        setMessages(mapped);
        setData([]);
        processedDataIndexRef.current = 0;
        turnMessageIdRef.current = null;
        turnSourcesRef.current = null;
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
    persistedIdByClientId,
    feedbackByMessageId,
    sourcesByMessageId,
    groundingByMessageId,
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
