// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import m0000 from './20261207093450_first/migration.sql';
import m0001 from './20261207125427_outbox/migration.sql';
import m0002 from './20261207140325_outbox_failures/migration.sql';
import m0003 from './20261207140619_confirmed/migration.sql';
import m0004 from './20261207142725_intervals_connection/migration.sql';
import m0005 from './20261207151637_drizzle_v1_snapshot/migration.sql';
import m0006 from './20261207154923_import-progress/migration.sql';
import m0007 from './20261207172308_thresholds/migration.sql';
import m0008 from './20261207190553_goal-events/migration.sql';
import m0009 from './20261207191546_activity-load/migration.sql';
import m0010 from './20261207195310_availability-and-time-off/migration.sql';
import m0011 from './20261208125345_season-plans/migration.sql';
import m0012 from './20261208140025_activity-workout/migration.sql';
import m0013 from './20261208155537_exercise-lists/migration.sql';
import m0014 from './20261208174222_planned-vs-done/migration.sql';
import m0015 from './20261208175754_step-targets/migration.sql';
import m0016 from './20261208203450_chosen-sports/migration.sql';
import m0017 from './20261209071705_trade-offs/migration.sql';
import m0018 from './20261209100530_activity-measures/migration.sql';
import m0019 from './20261209115358_workout-reasons/migration.sql';
import m0020 from './20261209121059_proposals/migration.sql';
import m0021 from './20261209160851_missed-reasons/migration.sql';
import m0022 from './20261209182456_threshold-proposals/migration.sql';
import m0023 from './20261209192908_workout-options/migration.sql';
import m0024 from './20261209193751_pain-reports/migration.sql';
import m0025 from './20261210065516_told-notices/migration.sql';
import m0026 from './20261210133620_activity-questions/migration.sql';
import m0027 from './20261210134035_coach-turns/migration.sql';
import m0028 from './20261210135046_week-reasons/migration.sql';
import m0029 from './20261210182445_race-weeks/migration.sql';
import m0030 from './20261210195533_coach-settings/migration.sql';
import m0031 from './20261210221527_readiness/migration.sql';
import m0032 from './20261210221759_forecasts/migration.sql';
import m0033 from './20261211092130_check-ins/migration.sql';
import m0034 from './20261211193103_step-bands/migration.sql';
import m0035 from './20261211202444_apple-health/migration.sql';
import m0036 from './20261214110010_coach-pain-drafts/migration.sql';
import m0037 from './20261214170700_coach-tab-on/migration.sql';
import m0038 from './20261214190712_insights/migration.sql';
import m0039 from './20261215073810_readiness-on/migration.sql';
import m0040 from './20261215103237_strength_focus/migration.sql';
import m0041 from './20261215122614_coach-conversations/migration.sql';
import m0042 from './20261215145315_coach-turns-unasked/migration.sql';
import m0043 from './20261215182919_course-types/migration.sql';
import m0044 from './20261216124815_weekly-review-switch/migration.sql';
import m0045 from './20261216164432_insight-wins/migration.sql';
import m0046 from './20261216173414_weekly-review/migration.sql';
import m0047 from './20261217065004_weekly-review-opened/migration.sql';
import m0048 from './20261217071533_races/migration.sql';
import m0049 from './20261217095657_forecast-phase/migration.sql';
import m0050 from './20261217154308_workout-review-switch/migration.sql';
import m0051 from './20261217163830_season-plan-format/migration.sql';
import m0052 from './20261217171901_seen-hints/migration.sql';
import m0053 from './20261217172604_workout-reviews/migration.sql';
import m0054 from './20261217181302_threshold-history/migration.sql';
import m0055 from './20261217183006_time-in-zones/migration.sql';
import m0056 from './20261217183256_best-efforts/migration.sql';
import m0057 from './20261217203215_bests-hidden/migration.sql';
import m0058 from './20261218082123_hidden-efforts/migration.sql';
import m0059 from './20261218100707_consents/migration.sql';
import m0060 from './20261218122801_not-planned/migration.sql';
import m0061 from './20261219093126_exercise_changes/migration.sql';
import m0062 from './20261219095315_exercise_marks/migration.sql';
import m0063 from './20261219131245_coach-cards/migration.sql';
import m0064 from './20261219182217_forecast-judgement/migration.sql';
import m0065 from './20261220124027_activity-exercises/migration.sql';
import m0066 from './20261221105508_still-possible/migration.sql';
import m0067 from './20261221111538_coach-time-off/migration.sql';
import m0068 from './20261228091143_subscription/migration.sql';
import m0069 from './20261228115050_unclear-purchase/migration.sql';
import m0070 from './20261228140230_purchase-without-draft/migration.sql';
import m0071 from './20261228141325_entitlement-billing/migration.sql';
import m0072 from './20261229095226_coach-limit-raised/migration.sql';
import m0073 from './20261231103506_first-threshold/migration.sql';

  export default {
    migrations: {
      "20261207093450_first": m0000,
"20261207125427_outbox": m0001,
"20261207140325_outbox_failures": m0002,
"20261207140619_confirmed": m0003,
"20261207142725_intervals_connection": m0004,
"20261207151637_drizzle_v1_snapshot": m0005,
"20261207154923_import-progress": m0006,
"20261207172308_thresholds": m0007,
"20261207190553_goal-events": m0008,
"20261207191546_activity-load": m0009,
"20261207195310_availability-and-time-off": m0010,
"20261208125345_season-plans": m0011,
"20261208140025_activity-workout": m0012,
"20261208155537_exercise-lists": m0013,
"20261208174222_planned-vs-done": m0014,
"20261208175754_step-targets": m0015,
"20261208203450_chosen-sports": m0016,
"20261209071705_trade-offs": m0017,
"20261209100530_activity-measures": m0018,
"20261209115358_workout-reasons": m0019,
"20261209121059_proposals": m0020,
"20261209160851_missed-reasons": m0021,
"20261209182456_threshold-proposals": m0022,
"20261209192908_workout-options": m0023,
"20261209193751_pain-reports": m0024,
"20261210065516_told-notices": m0025,
"20261210133620_activity-questions": m0026,
"20261210134035_coach-turns": m0027,
"20261210135046_week-reasons": m0028,
"20261210182445_race-weeks": m0029,
"20261210195533_coach-settings": m0030,
"20261210221527_readiness": m0031,
"20261210221759_forecasts": m0032,
"20261211092130_check-ins": m0033,
"20261211193103_step-bands": m0034,
"20261211202444_apple-health": m0035,
"20261214110010_coach-pain-drafts": m0036,
"20261214170700_coach-tab-on": m0037,
"20261214190712_insights": m0038,
"20261215073810_readiness-on": m0039,
"20261215103237_strength_focus": m0040,
"20261215122614_coach-conversations": m0041,
"20261215145315_coach-turns-unasked": m0042,
"20261215182919_course-types": m0043,
"20261216124815_weekly-review-switch": m0044,
"20261216164432_insight-wins": m0045,
"20261216173414_weekly-review": m0046,
"20261217065004_weekly-review-opened": m0047,
"20261217071533_races": m0048,
"20261217095657_forecast-phase": m0049,
"20261217154308_workout-review-switch": m0050,
"20261217163830_season-plan-format": m0051,
"20261217171901_seen-hints": m0052,
"20261217172604_workout-reviews": m0053,
"20261217181302_threshold-history": m0054,
"20261217183006_time-in-zones": m0055,
"20261217183256_best-efforts": m0056,
"20261217203215_bests-hidden": m0057,
"20261218082123_hidden-efforts": m0058,
"20261218100707_consents": m0059,
"20261218122801_not-planned": m0060,
"20261219093126_exercise_changes": m0061,
"20261219095315_exercise_marks": m0062,
"20261219131245_coach-cards": m0063,
"20261219182217_forecast-judgement": m0064,
"20261220124027_activity-exercises": m0065,
"20261221105508_still-possible": m0066,
"20261221111538_coach-time-off": m0067,
"20261228091143_subscription": m0068,
"20261228115050_unclear-purchase": m0069,
"20261228140230_purchase-without-draft": m0070,
"20261228141325_entitlement-billing": m0071,
"20261229095226_coach-limit-raised": m0072,
"20261231103506_first-threshold": m0073
}
  }
  