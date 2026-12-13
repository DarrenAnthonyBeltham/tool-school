'use client';

import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Textarea } from '@tool-school/ui';
import { MessageSquare, Pencil, Pin, Reply, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import { formatDate } from '@/lib/format';

interface DiscussionItem {
  id: string;
  parentId: string | null;
  body: string;
  isPinned: boolean;
  isCreatorAnswer: boolean;
  createdAt: string;
  updatedAt?: string;
  authorName: string;
  authorRole: string;
  isMine: boolean;
}

interface DiscussionListResponse {
  canPost: boolean;
  canModerate: boolean;
  items: DiscussionItem[];
}

function wasEdited(item: DiscussionItem): boolean {
  if (!item.updatedAt) {
    return false;
  }
  return new Date(item.updatedAt).getTime() - new Date(item.createdAt).getTime() > 1500;
}

export function ChapterDiscussionSection({
  courseSlug,
  chapterId,
  isAuthenticated
}: {
  courseSlug: string;
  chapterId: string;
  isAuthenticated: boolean;
}) {
  const [data, setData] = useState<DiscussionListResponse | null>(null);
  const [questionBody, setQuestionBody] = useState('');
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadDiscussions = useCallback(async () => {
    try {
      const response = await apiClientFetch<DiscussionListResponse>(
        `/api/learn/${encodeURIComponent(courseSlug)}/chapters/${chapterId}/discussions`
      );
      setData(response);
    } catch {
      setData(null);
    }
  }, [courseSlug, chapterId]);

  useEffect(() => {
    setReplyingToId(null);
    setReplyBody('');
    setEditingId(null);
    setEditBody('');
    setConfirmDeleteId(null);
    setErrorMessage(null);
    void loadDiscussions();
  }, [loadDiscussions]);

  async function handlePost(event: FormEvent<HTMLFormElement>, parentId: string | null) {
    event.preventDefault();
    const content = (parentId ? replyBody : questionBody).trim();
    if (content.length < 3) {
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      await apiClientFetch(
        `/api/learn/${encodeURIComponent(courseSlug)}/chapters/${chapterId}/discussions`,
        {
          method: 'POST',
          body: JSON.stringify({
            body: content,
            parentId
          })
        }
      );
      if (parentId) {
        setReplyBody('');
        setReplyingToId(null);
      } else {
        setQuestionBody('');
      }
      await loadDiscussions();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to post discussion.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>, discussionId: string) {
    event.preventDefault();
    const trimmed = editBody.trim();
    if (trimmed.length < 3) {
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      await apiClientFetch(`/api/learn/discussions/${discussionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ body: trimmed })
      });
      setEditingId(null);
      setEditBody('');
      await loadDiscussions();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to update post.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTogglePin(item: DiscussionItem) {
    setErrorMessage(null);
    try {
      await apiClientFetch(`/api/learn/discussions/${item.id}/pin`, {
        method: 'PATCH',
        body: JSON.stringify({ isPinned: !item.isPinned })
      });
      await loadDiscussions();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to update pin.'
      );
    }
  }

  async function handleDelete(discussionId: string) {
    setErrorMessage(null);
    try {
      await apiClientFetch(`/api/learn/discussions/${discussionId}`, {
        method: 'DELETE'
      });
      setConfirmDeleteId(null);
      await loadDiscussions();
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError ? error.message : 'Unable to delete post.'
      );
    }
  }

  if (!data) {
    return null;
  }

  const topLevel = data.items.filter((item) => item.parentId === null);
  const repliesByParent = new Map<string, DiscussionItem[]>();
  for (const item of data.items) {
    if (item.parentId) {
      const list = repliesByParent.get(item.parentId) ?? [];
      list.push(item);
      repliesByParent.set(item.parentId, list);
    }
  }

  return (
    <Card className="mt-10">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <MessageSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          Chapter Q&amp;A &amp; Peer Discussion ({topLevel.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {errorMessage && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {errorMessage}
          </p>
        )}

        {data.canPost ? (
          <form onSubmit={(event) => void handlePost(event, null)} className="space-y-2.5">
            <Textarea
              rows={2}
              minLength={3}
              maxLength={2000}
              value={questionBody}
              onChange={(event) => setQuestionBody(event.target.value)}
              placeholder="Ask a question about this chapter, share an edge case, or post a benchmark note..."
            />
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={submitting || questionBody.trim().length < 3}>
                {submitting ? 'Posting...' : 'Post Question'}
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {isAuthenticated
              ? 'Enroll in this playbook to participate in chapter Q&A.'
              : 'Sign in and enroll to ask questions and reply in chapter Q&A.'}
          </p>
        )}

        {topLevel.length === 0 ? (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            No questions on this chapter yet. Start the thread above.
          </p>
        ) : (
          <div className="space-y-4">
            {topLevel.map((question) => {
              const replies = repliesByParent.get(question.id) ?? [];
              return (
                <div
                  key={question.id}
                  className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-950/60"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {question.authorName}
                      </span>
                      {question.isCreatorAnswer && <Badge variant="accent">Creator</Badge>}
                      {question.isPinned && (
                        <Badge variant="success">
                          <Pin className="h-3 w-3" />
                          Pinned
                        </Badge>
                      )}
                      <span className="text-[11px] text-zinc-400">
                        {formatDate(question.createdAt)}
                        {wasEdited(question) ? ' · edited' : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {data.canPost && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setReplyingToId((prev) => (prev === question.id ? null : question.id))
                          }
                        >
                          <Reply className="h-3.5 w-3.5" />
                          Reply
                        </Button>
                      )}
                      {question.isMine && editingId !== question.id && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label="Edit post"
                          onClick={() => {
                            setEditingId(question.id);
                            setEditBody(question.body);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {data.canModerate && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleTogglePin(question)}
                        >
                          <Pin className="h-3.5 w-3.5" />
                          {question.isPinned ? 'Unpin' : 'Pin'}
                        </Button>
                      )}
                      {(question.isMine || data.canModerate) &&
                        (confirmDeleteId === question.id ? (
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void handleDelete(question.id)}
                              className="border-rose-300 text-rose-600 dark:border-rose-500/40 dark:text-rose-400"
                            >
                              Confirm
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label="Delete post"
                            onClick={() => setConfirmDeleteId(question.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          </Button>
                        ))}
                    </div>
                  </div>

                  {editingId === question.id ? (
                    <form
                      onSubmit={(event) => void handleSaveEdit(event, question.id)}
                      className="mt-2 space-y-2"
                    >
                      <Textarea
                        rows={2}
                        minLength={3}
                        maxLength={2000}
                        value={editBody}
                        onChange={(event) => setEditBody(event.target.value)}
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditingId(null);
                            setEditBody('');
                          }}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={submitting || editBody.trim().length < 3}
                        >
                          Save
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                      {question.body}
                    </p>
                  )}

                  {replies.length > 0 && (
                    <div className="mt-3 space-y-2 border-l-2 border-indigo-200 pl-3 dark:border-indigo-500/30">
                      {replies.map((reply) => (
                        <div
                          key={reply.id}
                          className="rounded-lg bg-white p-3 dark:bg-zinc-900"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                {reply.authorName}
                              </span>
                              {reply.isCreatorAnswer && (
                                <Badge variant="accent">Creator Answer</Badge>
                              )}
                              <span className="text-[11px] text-zinc-400">
                                {formatDate(reply.createdAt)}
                                {wasEdited(reply) ? ' · edited' : ''}
                              </span>
                            </div>
                            <div className="flex items-center gap-1">
                              {reply.isMine && editingId !== reply.id && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  aria-label="Edit reply"
                                  onClick={() => {
                                    setEditingId(reply.id);
                                    setEditBody(reply.body);
                                  }}
                                >
                                  <Pencil className="h-3 w-3" />
                                </Button>
                              )}
                              {(reply.isMine || data.canModerate) &&
                                (confirmDeleteId === reply.id ? (
                                  <div className="flex items-center gap-1">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => void handleDelete(reply.id)}
                                      className="border-rose-300 text-rose-600 dark:border-rose-500/40 dark:text-rose-400"
                                    >
                                      Confirm
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => setConfirmDeleteId(null)}
                                    >
                                      Cancel
                                    </Button>
                                  </div>
                                ) : (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    aria-label="Delete reply"
                                    onClick={() => setConfirmDeleteId(reply.id)}
                                  >
                                    <Trash2 className="h-3 w-3 text-rose-500" />
                                  </Button>
                                ))}
                            </div>
                          </div>

                          {editingId === reply.id ? (
                            <form
                              onSubmit={(event) => void handleSaveEdit(event, reply.id)}
                              className="mt-2 space-y-2"
                            >
                              <Textarea
                                rows={2}
                                minLength={3}
                                maxLength={2000}
                                value={editBody}
                                onChange={(event) => setEditBody(event.target.value)}
                              />
                              <div className="flex justify-end gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    setEditingId(null);
                                    setEditBody('');
                                  }}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  type="submit"
                                  size="sm"
                                  disabled={submitting || editBody.trim().length < 3}
                                >
                                  Save
                                </Button>
                              </div>
                            </form>
                          ) : (
                            <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                              {reply.body}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {replyingToId === question.id && (
                    <form
                      onSubmit={(event) => void handlePost(event, question.id)}
                      className="mt-3 space-y-2"
                    >
                      <Textarea
                        rows={2}
                        minLength={3}
                        maxLength={2000}
                        value={replyBody}
                        onChange={(event) => setReplyBody(event.target.value)}
                        placeholder="Write a helpful reply..."
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setReplyingToId(null);
                            setReplyBody('');
                          }}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={submitting || replyBody.trim().length < 3}
                        >
                          Post Reply
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
