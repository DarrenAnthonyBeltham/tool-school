import { Hono } from 'hono';
import { requireRole } from '../middleware/auth';
import type { AppBindings } from '../types';
import { studioAnalyticsRoutes } from './studio/analytics';
import { studioChapterRoutes } from './studio/chapters';
import { studioCourseRoutes } from './studio/courses';
import { studioLabRoutes } from './studio/labs';

export const studioRoutes = new Hono<AppBindings>({ strict: false });

studioRoutes.use('*', requireRole(['CREATOR', 'ADMIN']));

studioRoutes.route('/', studioAnalyticsRoutes);
studioRoutes.route('/', studioCourseRoutes);
studioRoutes.route('/', studioChapterRoutes);
studioRoutes.route('/', studioLabRoutes);
