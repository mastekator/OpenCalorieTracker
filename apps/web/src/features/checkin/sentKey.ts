/** What the weekly explanation sends: one line for the check-in and for Settings → AI. */
export const sentKey = (withWeight: boolean, withActivity: boolean) =>
  withWeight
    ? withActivity
      ? 'checkin.ai.sent_activity'
      : 'checkin.ai.sent'
    : withActivity
      ? 'checkin.ai.sent_no_weight_activity'
      : 'checkin.ai.sent_no_weight';
