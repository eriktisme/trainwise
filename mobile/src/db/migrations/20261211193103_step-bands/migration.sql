-- Versions the phone already holds name only each Sport's first bands, so a step kept from an earlier Version showed the wrong ones; clearing the confirmed copy's reasons makes the next Update send them again, while the plan still opens offline.
UPDATE `confirmed_season_plan_versions` SET `reasons` = NULL;
