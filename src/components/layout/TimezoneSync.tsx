'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useSupabaseAuth } from '@/providers/SupabaseAuthProvider';
import { updateProfileAction } from '@/lib/actions/authActions';
import { isValidTimeZone } from '@/lib/utils/date';

/**
 * Keeps the profile timezone equal to the device's. The server uses it to decide
 * "today" and "this month", and the forms fill in today's date from the device,
 * so the two must agree (otherwise, near midnight at a month change, a new entry
 * lands outside the month the totals count). There is no manual timezone setting.
 */
export function TimezoneSync() {
  const { userProfile, refreshProfile } = useSupabaseAuth();
  const router = useRouter();
  const tried = useRef<string | null>(null);

  useEffect(() => {
    if (!userProfile) return;
    const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!isValidTimeZone(device) || userProfile.timezone === device || tried.current === device) return;
    tried.current = device; // once per device timezone, even if the update fails
    updateProfileAction({ timezone: device }).then(async (result) => {
      if (!result.success) return;
      await refreshProfile();
      router.refresh(); // re-render server totals for the right month
    });
  }, [userProfile, refreshProfile, router]);

  return null;
}
