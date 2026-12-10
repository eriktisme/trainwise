-- Versions the phone already holds came without their Weeks' reasons; clearing the confirmed copy's reasons makes the next Update send them again, while the plan still opens offline.
UPDATE `confirmed_season_plan_versions` SET `reasons` = NULL;
