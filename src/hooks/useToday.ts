import { useSyncExternalStore } from 'react';
import { todayInTimeZone } from '@/lib/utils/date';
import { localToday } from '@/lib/utils/goals';

const subscribe = () => () => {};
const utcToday = () => todayInTimeZone('UTC');

/**
 * Today's date (YYYY-MM-DD) for anything rendered on the server too.
 * The server and the browser can be on different calendar days, which breaks
 * hydration. Both render the UTC date first, then the browser switches to the
 * user's local date.
 */
export function useToday(): string {
  return useSyncExternalStore(subscribe, () => localToday(), utcToday);
}
