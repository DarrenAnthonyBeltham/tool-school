import { Hono } from 'hono';
import type { AppBindings } from '../types';
import { billingOrderRoutes } from './billing/orders';
import { billingOverviewRoutes } from './billing/overview';
import { billingReferralRoutes } from './billing/referrals';

export const billingRoutes = new Hono<AppBindings>();

billingRoutes.route('/', billingOverviewRoutes);
billingRoutes.route('/', billingOrderRoutes);
billingRoutes.route('/', billingReferralRoutes);
