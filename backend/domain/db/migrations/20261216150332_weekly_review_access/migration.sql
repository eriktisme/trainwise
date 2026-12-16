-- athletes/README.md, "Coach Settings": the API sets its own Athlete's Weekly Review switch, as it does the others.
GRANT UPDATE (notify_weekly_review) ON athletes.coach_settings TO trainwise_api;
