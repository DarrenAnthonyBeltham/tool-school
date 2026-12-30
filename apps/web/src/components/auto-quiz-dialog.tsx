'use client';

import {
  canUseQuizDifficulty,
  type AutoQuizPayload,
  type ChatQuizStatus,
  type PlanTier,
  type QuizDifficulty
} from '@tool-school/shared';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Progress
} from '@tool-school/ui';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Lock,
  RotateCcw,
  XCircle
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';

interface AutoQuizApiResponse {
  quiz: AutoQuizPayload;
  difficulty: QuizDifficulty;
  usage: {
    model: string;
    promptTokens: number;
    completionTokens: number;
    costUsd: string;
  };
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

const DIFFICULTY_OPTIONS: Array<{
  value: QuizDifficulty;
  label: string;
  requiredLabel: string | null;
}> = [
  { value: 'STANDARD', label: 'Standard', requiredLabel: null },
  { value: 'APPLIED', label: 'Applied', requiredLabel: 'PRO' },
  { value: 'INTERVIEW', label: 'Interview', requiredLabel: 'MAX' }
];

export function AutoQuizDialog({
  courseId,
  courseSlug,
  chapterId,
  chapterTitle,
  planTier = 'FREE',
  onScoreSaved,
  onQuizStateChange
}: {
  courseId: string;
  courseSlug: string;
  chapterId: string;
  chapterTitle: string;
  planTier?: PlanTier;
  onScoreSaved: (chapterId: string, score: number) => void;
  onQuizStateChange?: (state: {
    open: boolean;
    status: ChatQuizStatus | null;
    difficulty: QuizDifficulty;
    activeQuestionHeading: string | null;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('STANDARD');
  const [lockedHint, setLockedHint] = useState<string | null>(null);
  const [quiz, setQuiz] = useState<AutoQuizPayload | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selections, setSelections] = useState<Record<string, number>>({});
  const [submittedScore, setSubmittedScore] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingScore, setIsSavingScore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setQuiz(null);
    setCurrentIndex(0);
    setSelections({});
    setSubmittedScore(null);
    setErrorMessage(null);
    setLockedHint(null);
  }, [chapterId]);

  async function generateQuiz(targetDifficulty: QuizDifficulty = difficulty) {
    setIsGenerating(true);
    setErrorMessage(null);
    setLockedHint(null);
    setQuiz(null);
    setCurrentIndex(0);
    setSelections({});
    setSubmittedScore(null);

    try {
      const response = await apiClientFetch<AutoQuizApiResponse>('/api/ai/quiz', {
        method: 'POST',
        body: JSON.stringify({ courseId, chapterId, difficulty: targetDifficulty })
      });
      setQuiz(response.quiz);
    } catch (error) {
      if (error instanceof ClientApiError) {
        setErrorMessage(error.message);
      } else if (error instanceof Error) {
        setErrorMessage(`Quiz request failed: ${error.message}`);
      } else {
        setErrorMessage('Unable to generate quiz right now.');
      }
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleSubmitQuiz() {
    if (!quiz) {
      return;
    }

    let correctCount = 0;
    for (const question of quiz.questions) {
      if (selections[question.id] === question.correctOptionIndex) {
        correctCount += 1;
      }
    }

    const scorePercent = Math.round((correctCount / quiz.questions.length) * 100);
    setSubmittedScore(scorePercent);
    setCurrentIndex(0);
    setIsSavingScore(true);

    try {
      await apiClientFetch(
        `/api/learn/${courseSlug}/chapters/${chapterId}/progress`,
        {
          method: 'PUT',
          body: JSON.stringify({
            quizScore: scorePercent,
            isCompleted: scorePercent >= 60 ? true : undefined
          })
        }
      );
      onScoreSaved(chapterId, scorePercent);
    } catch (error) {
      setErrorMessage(
        error instanceof ClientApiError || error instanceof Error
          ? error.message
          : 'Unable to save quiz score.'
      );
    } finally {
      setIsSavingScore(false);
    }
  }

  const totalQuestions = quiz?.questions.length ?? 0;
  const activeQuestion = quiz?.questions[currentIndex] ?? null;
  const answeredCount = Object.keys(selections).length;
  const allAnswered = Boolean(quiz && answeredCount === totalQuestions);
  const isGraded = submittedScore !== null;

  useEffect(() => {
    onQuizStateChange?.({
      open,
      status: !open ? null : isGraded ? 'submitted' : 'in_progress',
      difficulty,
      activeQuestionHeading: activeQuestion?.citationHeading ?? null
    });
  }, [activeQuestion?.citationHeading, difficulty, isGraded, onQuizStateChange, open]);

  const correctTotal = quiz
    ? quiz.questions.filter(
        (question) => selections[question.id] === question.correctOptionIndex
      ).length
    : 0;

  const progressValue =
    totalQuestions === 0
      ? 0
      : isGraded
        ? submittedScore
        : Math.round((answeredCount / totalQuestions) * 100);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen && !quiz && !isGenerating) {
          void generateQuiz();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <ClipboardCheck className="h-3.5 w-3.5" />
          Test My Understanding
        </Button>
      </DialogTrigger>

      <DialogContent className="flex max-h-[88vh] max-w-2xl flex-col gap-0 overflow-hidden border-zinc-200 p-0 shadow-2xl focus:outline-none dark:border-zinc-800">
        <div className="shrink-0 border-b border-zinc-200 bg-zinc-50/80 px-6 py-5 pr-12 dark:border-zinc-800 dark:bg-zinc-900/70">
          <DialogHeader className="space-y-1 text-left">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md border border-black/10 bg-[#f2efe9] text-[#1d4ed8] dark:border-white/10 dark:bg-[#24262b] dark:text-[#60a5fa]">
                <ClipboardCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
              </span>
              <DialogTitle className="text-base font-semibold tracking-tight text-[#1a1917] dark:text-[#eceae4]">
                Chapter mastery check
              </DialogTitle>
            </div>
            <DialogDescription className="line-clamp-1 text-xs text-zinc-500 dark:text-zinc-400">
              {chapterTitle}
            </DialogDescription>
          </DialogHeader>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {DIFFICULTY_OPTIONS.map((option) => {
              const unlocked = canUseQuizDifficulty(planTier, option.value);
              const isSelected = difficulty === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => {
                    if (!unlocked) {
                      setLockedHint(
                        `${option.label} difficulty unlocks on ${option.requiredLabel === 'MAX' ? 'Staff Max' : 'Builder Pro'}.`
                      );
                      return;
                    }
                    setDifficulty(option.value);
                    void generateQuiz(option.value);
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    isSelected
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300'
                      : unlocked
                        ? 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                        : 'border-zinc-200/80 bg-zinc-100/70 text-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-500'
                  }`}
                >
                  {!unlocked && <Lock className="h-2.5 w-2.5" />}
                  <span>{option.label}</span>
                  {!unlocked && option.requiredLabel && (
                    <span className="font-mono text-[9px]">{option.requiredLabel}</span>
                  )}
                </button>
              );
            })}
          </div>

          {lockedHint && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[11px] text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
              <span>{lockedHint}</span>
              <Link href="/pricing" className="font-semibold underline">
                Compare Plans
              </Link>
            </div>
          )}

          {quiz && (
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  {quiz.questions.map((question, idx) => {
                    const isCurrent = idx === currentIndex;
                    const isAnswered = selections[question.id] !== undefined;
                    const isCorrect =
                      selections[question.id] === question.correctOptionIndex;

                    let pillStyle =
                      'border-zinc-200 bg-white text-zinc-500 hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-400';

                    if (isGraded) {
                      pillStyle = isCorrect
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300';
                    } else if (isAnswered) {
                      pillStyle =
                        'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-300';
                    }

                    return (
                      <button
                        key={question.id}
                        type="button"
                        onClick={() => setCurrentIndex(idx)}
                        className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-all ${pillStyle} ${
                          isCurrent
                            ? 'ring-2 ring-indigo-500 ring-offset-2 ring-offset-zinc-50 dark:ring-offset-zinc-900'
                            : ''
                        }`}
                        aria-label={`Jump to question ${idx + 1}`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>

                <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  {isGraded
                    ? `${correctTotal}/${totalQuestions} correct`
                    : `${answeredCount}/${totalQuestions} answered`}
                </span>
              </div>

              <Progress value={progressValue} className="h-1.5" />
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {isGenerating && (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 dark:border-indigo-500/30 dark:bg-indigo-500/10">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400" />
              </div>
              <p className="mt-4 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Drafting chapter-grounded questions...
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Checking key sections and building 5 multiple-choice checks.
              </p>
            </div>
          )}

          {errorMessage && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              <span className="leading-relaxed">{errorMessage}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isGenerating}
                onClick={() => void generateQuiz()}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          )}

          {quiz && activeQuestion && (
            <div className="space-y-5">
              {isGraded && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3.5 ${
                    submittedScore >= 60
                      ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10'
                      : 'border-amber-200 bg-amber-50/70 dark:border-amber-500/30 dark:bg-amber-500/10'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg font-mono text-sm font-bold ${
                        submittedScore >= 60
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {submittedScore}%
                    </div>
                    <div>
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                        <Award className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        {submittedScore >= 80
                          ? 'Strong mastery'
                          : submittedScore >= 60
                            ? 'Chapter passed'
                            : 'Review recommended'}
                      </p>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400">
                        {correctTotal} of {totalQuestions} correct · Saved to your chapter progress
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void generateQuiz()}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    New Quiz
                  </Button>
                </div>
              )}

              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="accent">
                    Question {currentIndex + 1} of {totalQuestions}
                  </Badge>
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-2.5 py-1 font-mono text-[11px] text-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-300">
                    <BookOpen className="h-3 w-3 text-zinc-400" />
                    {activeQuestion.citationHeading}
                  </span>
                </div>

                <h3 className="text-[15px] font-semibold leading-relaxed text-zinc-900 dark:text-zinc-50">
                  {activeQuestion.question}
                </h3>
              </div>

              <div className="space-y-2.5">
                {activeQuestion.options.map((option, optIndex) => {
                  const selectedOption = selections[activeQuestion.id];
                  const isChosen = selectedOption === optIndex;
                  const isCorrect = activeQuestion.correctOptionIndex === optIndex;
                  const letter = OPTION_LETTERS[optIndex] ?? String(optIndex + 1);

                  let cardClass =
                    'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-900';
                  let badgeClass =
                    'border-zinc-200 bg-zinc-50 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400';

                  if (isGraded) {
                    if (isCorrect) {
                      cardClass =
                        'border-emerald-500/70 bg-emerald-50/70 text-emerald-950 dark:border-emerald-500/50 dark:bg-emerald-500/10 dark:text-emerald-100';
                      badgeClass =
                        'border-emerald-500 bg-emerald-600 text-white';
                    } else if (isChosen && !isCorrect) {
                      cardClass =
                        'border-rose-500/70 bg-rose-50/70 text-rose-950 dark:border-rose-500/50 dark:bg-rose-500/10 dark:text-rose-100';
                      badgeClass =
                        'border-rose-500 bg-rose-600 text-white';
                    } else {
                      cardClass =
                        'border-zinc-200/70 bg-zinc-50/40 text-zinc-400 dark:border-zinc-800/70 dark:bg-zinc-950/40 dark:text-zinc-500';
                    }
                  } else if (isChosen) {
                    cardClass =
                      'border-indigo-500 bg-indigo-50/70 text-indigo-950 ring-1 ring-indigo-500/30 dark:border-indigo-400 dark:bg-indigo-500/15 dark:text-indigo-50';
                    badgeClass =
                      'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500';
                  }

                  return (
                    <button
                      key={optIndex}
                      type="button"
                      disabled={isGraded}
                      onClick={() =>
                        setSelections((prev) => ({
                          ...prev,
                          [activeQuestion.id]: optIndex
                        }))
                      }
                      className={`group flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left text-sm leading-relaxed transition-all disabled:cursor-default ${cardClass}`}
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold transition-colors ${badgeClass}`}
                      >
                        {letter}
                      </span>
                      <span className="flex-1 text-[13px] leading-relaxed">
                        {option}
                      </span>
                      {isGraded && isCorrect && (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      )}
                      {isGraded && isChosen && !isCorrect && (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                      )}
                    </button>
                  );
                })}
              </div>

              {isGraded && (
                <div className="rounded-xl border border-zinc-200 border-l-4 border-l-indigo-500 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:border-l-indigo-400 dark:bg-zinc-900/80">
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    Explanation
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                    {activeQuestion.explanation}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {quiz && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-zinc-200 bg-zinc-50/80 px-6 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/70">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Previous
            </Button>

            <div className="flex items-center gap-2">
              {currentIndex < totalQuestions - 1 ? (
                <Button
                  type="button"
                  size="sm"
                  variant={isGraded ? 'outline' : 'primary'}
                  onClick={() =>
                    setCurrentIndex((prev) => Math.min(totalQuestions - 1, prev + 1))
                  }
                >
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : null}

              {!isGraded && (currentIndex === totalQuestions - 1 || allAnswered) && (
                <Button
                  type="button"
                  size="sm"
                  disabled={!allAnswered || isSavingScore}
                  onClick={() => void handleSubmitQuiz()}
                >
                  {isSavingScore ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Grading...
                    </>
                  ) : (
                    'Submit Answers'
                  )}
                </Button>
              )}

              {isGraded && currentIndex === totalQuestions - 1 && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setOpen(false)}
                >
                  Done
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}