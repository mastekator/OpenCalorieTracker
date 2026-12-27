/**
 * What the weekly explanation sends: one line for the check-in and for Settings → AI.
 * `withProfile` alone: the goal and the profile go, but the week has no weight change to send.
 */
export const sentKey = (
  withWeight: boolean,
  withActivity: boolean,
  withProfile = withWeight,
) =>
  withWeight
    ? withActivity
      ? 'checkin.ai.sent_activity'
      : 'checkin.ai.sent'
    : withProfile
      ? withActivity
        ? 'checkin.ai.sent_profile_activity'
        : 'checkin.ai.sent_profile'
      : withActivity
        ? 'checkin.ai.sent_no_weight_activity'
        : 'checkin.ai.sent_no_weight';
