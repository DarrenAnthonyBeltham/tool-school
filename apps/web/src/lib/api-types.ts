import type {
  BillingCycle,
  ChapterIndexStatus,
  CourseLevel,
  CourseStatus,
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
  contentMd: string | null;
  updatedAt: string;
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
  mode: 'UPDATED' | 'LIVE_SANDBOX' | 'LOCAL_SIMULATION';
  planTier?: PlanTier;
  billingCycle?: BillingCycle;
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
