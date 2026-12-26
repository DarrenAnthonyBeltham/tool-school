import type {
  BillingCycle,
  ChapterIndexStatus,
  CourseLevel,
  CourseStatus,
  LabPrecheckReport,
  LabSubmissionStatus,
  NotificationChannel,
  NotificationEventType,
  NotificationStatus,
  OrderStatus,
  OrderType,
  PaymentProviderName,
  PlanComparisonRow,
  PlanDefinition,
  PlanEntitlements,
  PlanTier,
  SessionUser
} from '@tool-school/shared';

export interface PublicCourseSummary {
  id: string;
  slug: string;
  title: string;
  summary: string;
  category: string;
  level: CourseLevel;
  priceIdr: number;
  chapterCount: number;
  labCount?: number;
  totalLabMinutes?: number;
  reviewCount?: number;
  averageRating?: number | null;
  enrolledCount?: number;
  creatorName: string;
  creatorAvatarUrl: string | null;
}

export interface CatalogCourseItem {
  id: string;
  slug: string;
  title: string;
  summary: string;
  category: string;
  level: CourseLevel;
  priceIdr: number;
  coverKey: string | null;
  status: CourseStatus;
  createdAt: string;
  creatorName: string;
  creatorAvatarUrl: string | null;
  chapterCount?: number;
  labCount?: number;
  totalLabMinutes?: number;
  reviewCount?: number;
  averageRating?: number | null;
  enrolledCount?: number;
}

export interface CatalogResponse {
  items: CatalogCourseItem[];
  categories?: string[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CourseLabPreview {
  id: string;
  position: number;
  title: string;
  slug: string;
  summary: string;
  estimatedMinutes: number;
  deliverableCount: number;
}

export interface CourseDetailResponse {
  course: CatalogCourseItem & {
    creatorId: string;
    updatedAt: string;
  };
  syllabus: Array<{
    id: string;
    position: number;
    title: string;
    slug: string;
    isFreePreview: boolean;
    indexStatus: ChapterIndexStatus;
    chunkCount: number;
    updatedAt: string;
  }>;
  labs?: CourseLabPreview[];
  reviewSummary?: {
    averageRating: number | null;
    reviewCount: number;
  };
  enrolledCount?: number;
  isEnrolled: boolean;
}

export interface StudioCourseRecord {
  id: string;
  creatorId: string;
  slug: string;
  title: string;
  summary: string;
  category: string;
  level: CourseLevel;
  priceIdr: number;
  coverKey: string | null;
  status: CourseStatus;
  createdAt: string;
  updatedAt: string;
  chapterCount?: number;
  labCount?: number;
  activeEnrollments?: number;
}

export interface StudioChapterRecord {
  id: string;
  courseId: string;
  position: number;
  title: string;
  slug: string;
  contentMd: string;
  pdfKey: string | null;
  isFreePreview: boolean;
  indexStatus: ChapterIndexStatus;
  chunkCount: number;
  updatedAt: string;
}

export interface StudioAnalyticsResponse {
  summary: {
    grossSalesIdr: number;
    platformFeeIdr: number;
    netEarningsIdr: number;
    activeEnrollments: number;
    publishedCourses: number;
  };
  qualityScorecard?: {
    passRatePercent: number | null;
    avgReviewLatencyHours: number | null;
    overdueSubmissionsCount: number;
    totalReviewedSubmissions: number;
    pendingReviewCount: number;
  };
  topAskedChapters: Array<{
    chapterId: string;
    chapterTitle: string;
    courseTitle: string;
    questionCount: number;
  }>;
}

export interface LearnChapterItem {
  id: string;
  position: number;
  title: string;
  slug: string;
  isFreePreview: boolean;
  indexStatus: ChapterIndexStatus;
  chunkCount: number;
  hasPdf: boolean;
  canRead: boolean;
  isCompleted: boolean;
  quizScore: number | null;
  isBookmarked?: boolean;
  noteMd?: string;
  contentMd: string | null;
  updatedAt: string;
}

export interface BookmarkNoteRecord {
  id: string;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  chapterId: string;
  chapterSlug: string;
  chapterTitle: string;
  chapterPosition: number;
  isBookmarked: boolean;
  contentMd: string;
  updatedAt: string;
}

export interface LabSubmissionRecord {
  id: string;
  labId: string;
  userId: string;
  repoUrl: string;
  liveUrl: string | null;
  notes: string;
  checkedItems: string[];
  status: LabSubmissionStatus;
  reviewerFeedback: string | null;
  isShowcased?: boolean;
  appealReason?: string | null;
  appealedAt?: string | null;
  precheckJson?: LabPrecheckReport | null;
  submittedAt: string;
  reviewedAt: string | null;
}

export interface CourseLabItem {
  id: string;
  courseId: string;
  chapterId: string | null;
  position: number;
  title: string;
  slug: string;
  summary: string;
  instructionsMd: string | null;
  starterRepoUrl: string | null;
  deliverableChecklist: string[];
  estimatedMinutes: number;
  submission: LabSubmissionRecord | null;
}

export interface CertificateSummary {
  id: string;
  certificateCode: string;
  issuedAt: string;
  completedChapters: number;
  completedLabs: number;
  averageQuizScore: number | null;
}

export interface CertificateRecord extends CertificateSummary {
  recipientName: string;
  courseId: string;
  courseTitle: string;
  courseSlug: string;
  category: string;
  level: CourseLevel;
  isPublic?: boolean;
}

export interface CourseReviewItem {
  id: string;
  authorName: string;
  authorAvatarUrl: string | null;
  rating: number;
  headline: string | null;
  body: string;
  verifiedEnrollment: boolean;
  isMine: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CourseReviewsResponse {
  summary: {
    averageRating: number | null;
    reviewCount: number;
    distribution: Record<'5' | '4' | '3' | '2' | '1', number>;
  };
  canReview: boolean;
  reviewEligibility?: {
    canReview: boolean;
    reason: string | null;
    completedChapters: number;
    requiredChapters: number;
    totalChapters: number;
  };
  viewerReview: CourseReviewItem | null;
  pagination?: {
    limit: number;
    offset: number;
    total: number;
    hasMore: boolean;
  };
  items: CourseReviewItem[];
}

export interface StudioLabRecord {
  id: string;
  courseId: string;
  chapterId: string | null;
  position: number;
  title: string;
  slug: string;
  summary: string;
  instructionsMd: string;
  starterRepoUrl: string | null;
  deliverableChecklist: string[];
  estimatedMinutes: number;
  createdAt: string;
  updatedAt: string;
  submissionCounts?: {
    submitted: number;
    passed: number;
    needsRevision: number;
  };
}

export interface StudioLabsResponse {
  labs: StudioLabRecord[];
  funnel: {
    enrolledCount: number;
    totalLabs: number;
    pendingReviewCount: number;
    passedCount: number;
    needsRevisionCount: number;
    totalSubmissions: number;
  };
}

export interface StudioLabSubmissionRecord {
  id: string;
  labId: string;
  labTitle: string;
  labPosition: number;
  deliverableChecklist: string[];
  studentName: string;
  studentEmail: string;
  repoUrl: string;
  liveUrl: string | null;
  notes: string;
  checkedItems: string[];
  status: LabSubmissionStatus;
  reviewerFeedback: string | null;
  isShowcased?: boolean;
  appealReason?: string | null;
  appealedAt?: string | null;
  precheckJson?: LabPrecheckReport | null;
  submittedAt: string;
  reviewedAt: string | null;
}

export interface NotificationPreferencesRecord {
  userId: string;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  whatsappPhone: string | null;
  enrollmentAlerts: boolean;
  progressNudges: boolean;
  certificateAlerts: boolean;
  updatedAt: string;
}

export interface NotificationLogRecord {
  id: string;
  channel: NotificationChannel;
  eventType: NotificationEventType;
  recipient: string;
  subject: string;
  bodyPreview: string;
  provider: string;
  status: NotificationStatus;
  providerRef: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface NotificationPreferencesResponse {
  preferences: NotificationPreferencesRecord;
  providers: {
    emailConfigured: boolean;
    emailProvider: string;
    whatsappConfigured: boolean;
    whatsappProvider: string;
  };
  recentLogs: NotificationLogRecord[];
}

export interface LearnWorkspaceResponse {
  course: {
    id: string;
    slug: string;
    title: string;
    summary: string;
    category: string;
    level: CourseLevel;
    priceIdr: number;
    creatorId: string;
  };
  hasActiveEnrollment: boolean;
  viewerPlan?: {
    planTier: PlanTier;
    planName: string;
    entitlements: PlanEntitlements;
  };
  certificate?: CertificateSummary | null;
  certificateEligibility?: {
    eligible: boolean;
    reason: string | null;
    completedChapters: number;
    totalChapters: number;
    passedLabs: number;
    totalLabs: number;
  };
  labs?: CourseLabItem[];
  labProgress?: {
    totalCount: number;
    passedCount: number;
    submittedCount: number;
    needsRevisionCount: number;
  };
  progress: {
    completedCount: number;
    totalCount: number;
    percent: number;
  };
  chapters: LearnChapterItem[];
}

export interface SessionMeResponse {
  user: SessionUser;
}

export interface BillingPlansResponse {
  plans: PlanDefinition[];
  comparisonRows: PlanComparisonRow[];
}

export interface BillingOverviewResponse {
  subscription: {
    planTier: PlanTier;
    billingCycle: BillingCycle;
    planExpiresAt?: string | null;
    aiProPriceIdr: number;
    aiMaxPriceIdr: number;
    activePlan: PlanDefinition;
    entitlements: PlanEntitlements;
    plans: PlanDefinition[];
  };
  quota: {
    messagesUsed: number;
    monthlyMessageLimit: number;
    quizzesUsed: number;
    monthlyQuizLimit: number | null;
    summariesUsed: number;
    totalTokensUsed: number;
    resetsAt: string;
  };
  ownedCourses: Array<{
    enrollmentId: string;
    enrolledAt: string;
    courseId: string;
    courseSlug: string;
    courseTitle: string;
    category: string;
    level: CourseLevel;
    totalChapters?: number;
    completedChapters?: number;
    totalLabs?: number;
    passedLabs?: number;
    pendingReviewLabs?: number;
    needsRevisionLabs?: number;
    certificateCode?: string | null;
    nextChapterSlug?: string | null;
  }>;
  orders: Array<{
    id: string;
    orderType: OrderType;
    courseId: string | null;
    courseTitle: string | null;
    courseSlug: string | null;
    targetPlanTier: PlanTier | null;
    billingCycle: BillingCycle | null;
    amountIdr: number;
    discountIdr?: number;
    promoCode?: string | null;
    platformFeeIdr: number;
    creatorNetIdr: number;
    status: OrderStatus;
    provider: PaymentProviderName;
    providerRef: string | null;
    createdAt: string;
    paidAt: string | null;
  }>;
}

export interface CheckoutResponse {
  order: {
    id: string;
    orderType: OrderType;
    courseId: string | null;
    targetPlanTier?: PlanTier | null;
    billingCycle?: BillingCycle | null;
    amountIdr: number;
    platformFeeIdr: number;
    creatorNetIdr: number;
    status: OrderStatus;
    provider: PaymentProviderName;
    providerRef: string;
  };
  checkoutUrl: string;
  mode: 'LIVE_SANDBOX' | 'LOCAL_SIMULATION' | 'free';
}

export interface SubscriptionChangeResponse {
  mode: 'UPDATED' | 'SCHEDULED_END_OF_CYCLE' | 'LIVE_SANDBOX' | 'LOCAL_SIMULATION';
  planTier?: PlanTier;
  billingCycle?: BillingCycle;
  effectiveAt?: string;
  checkoutUrl?: string;
  order?: {
    id: string;
    orderType: OrderType;
    targetPlanTier: PlanTier | null;
    billingCycle: BillingCycle | null;
    amountIdr: number;
    status: OrderStatus;
    provider: PaymentProviderName;
    providerRef: string;
  };
}
