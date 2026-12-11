-- athletes/README.md, "Coach Settings": the API sets its own Athlete's Check-in switch, as it does the others.
GRANT UPDATE (notify_check_ins) ON athletes.coach_settings TO trainwise_api;
