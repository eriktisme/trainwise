-- athletes/README.md, "Consents": a Command from the phone records its own Athlete's answers; athlete_profiles_update already limits it to that row.
GRANT UPDATE (tracking_answered_at, tracking_wording, health_data_agreed_at, health_data_wording, coach_agreed, coach_answered_at, coach_wording) ON athletes.athlete_profiles TO trainwise_api;
