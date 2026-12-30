import { and, eq } from 'drizzle-orm';
import { Worker } from 'bullmq';
import { labSubmissions } from '@tool-school/db';
import { db } from './db';
import { withDbRetry } from './db-retry';
import { runGithubLabPrecheck } from './lab-precheck';
import { rootLogger } from './logger';
import { bullMqConnection, LAB_GRADE_QUEUE_NAME, type LabGradeJobData } from './queue';

export async function persistLabPrecheckReport(params: {
  submissionId: string;
  submittedAt: Date;
  repoUrl: string;
  checkedCount: number;
}) {
  const report = await runGithubLabPrecheck(params.repoUrl, params.checkedCount);
  await withDbRetry(
    () =>
      db
        .update(labSubmissions)
        .set({ precheckJson: report })
        .where(
          and(
            eq(labSubmissions.id, params.submissionId),
            eq(labSubmissions.submittedAt, params.submittedAt)
          )
        ),
    { operation: 'persist_lab_precheck_report' }
  );
  return report;
}

const LAB_GRADE_TIMEOUT_MS = 120_000;

export function createLabGradeWorker() {
  const worker = new Worker<LabGradeJobData>(
    LAB_GRADE_QUEUE_NAME,
    async (job) => {
      const { submissionId, repoUrl, checkedCount, submittedAtIso } = job.data;
      const submittedAt = new Date(submittedAtIso);
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const report = await Promise.race([
        persistLabPrecheckReport({
          submissionId,
          submittedAt,
          repoUrl,
          checkedCount
        }),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            reject(new Error(`Lab grade job timed out after ${LAB_GRADE_TIMEOUT_MS}ms`));
          }, LAB_GRADE_TIMEOUT_MS);
        })
      ]).finally(() => {
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
        }
      });

      return { submissionId, verdict: report.recommendedVerdict };
    },
    {
      connection: bullMqConnection,
      concurrency: 3,
      lockDuration: 180_000,
      stalledInterval: 30_000,
      maxStalledCount: 2
    }
  );

  worker.on('failed', (job, error) => {
    rootLogger.error(
      { err: error, jobId: job?.id, submissionId: job?.data?.submissionId },
      'lab_grade_job_failed'
    );
  });

  return worker;
}
