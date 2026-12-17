-- athletes/README.md, "Coach Settings": the API sets its own Athlete's Workout Reviews switch, as it does the others.
GRANT UPDATE (notify_workout_reviews) ON athletes.coach_settings TO trainwise_api;
