-- coaching/README.md, "Insights": the Athlete dismisses an Insight on every phone with the dismissInsight Command.
GRANT UPDATE (dismissed_at) ON coaching.insights TO trainwise_api;
--> statement-breakpoint
-- athletes/README.md, "Coach Settings": the API sets its own Athlete's Insights switch, as it does the others.
GRANT UPDATE (notify_insights) ON athletes.coach_settings TO trainwise_api;
