'use client';

import { useEffect } from 'react';
import { captureReferralFromLocation } from '@/lib/analytics';

export function ReferralTracker() {
  useEffect(() => {
    captureReferralFromLocation();
  }, []);

  return null;
}
