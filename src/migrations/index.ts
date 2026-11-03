import * as migration_20261024_094312_initial from './20261024_094312_initial';
import * as migration_20261024_191500_people_born_on from './20261024_191500_people_born_on';
import * as migration_20261024_194840_forecast_models from './20261024_194840_forecast_models';
import * as migration_20261027_013500_quiz_questions from './20261027_013500_quiz_questions';
import * as migration_20261102_153225_result_submissions from './20261102_153225_result_submissions';
import * as migration_20261102_161150_contributors from './20261102_161150_contributors';
import * as migration_20261102_161646_category_proposals from './20261102_161646_category_proposals';
import * as migration_20261102_162152_config_reviews from './20261102_162152_config_reviews';
import * as migration_20261102_162542_duplicate_check from './20261102_162542_duplicate_check';
import * as migration_20261102_163417_contributor_spam from './20261102_163417_contributor_spam';
import * as migration_20261102_163718_review_demo_flag from './20261102_163718_review_demo_flag';

export const migrations = [
  {
    up: migration_20261024_094312_initial.up,
    down: migration_20261024_094312_initial.down,
    name: '20261024_094312_initial',
  },
  {
    up: migration_20261024_191500_people_born_on.up,
    down: migration_20261024_191500_people_born_on.down,
    name: '20261024_191500_people_born_on',
  },
  {
    up: migration_20261024_194840_forecast_models.up,
    down: migration_20261024_194840_forecast_models.down,
    name: '20261024_194840_forecast_models',
  },
  {
    up: migration_20261027_013500_quiz_questions.up,
    down: migration_20261027_013500_quiz_questions.down,
    name: '20261027_013500_quiz_questions',
  },
  {
    up: migration_20261102_153225_result_submissions.up,
    down: migration_20261102_153225_result_submissions.down,
    name: '20261102_153225_result_submissions',
  },
  {
    up: migration_20261102_161150_contributors.up,
    down: migration_20261102_161150_contributors.down,
    name: '20261102_161150_contributors',
  },
  {
    up: migration_20261102_161646_category_proposals.up,
    down: migration_20261102_161646_category_proposals.down,
    name: '20261102_161646_category_proposals',
  },
  {
    up: migration_20261102_162152_config_reviews.up,
    down: migration_20261102_162152_config_reviews.down,
    name: '20261102_162152_config_reviews',
  },
  {
    up: migration_20261102_162542_duplicate_check.up,
    down: migration_20261102_162542_duplicate_check.down,
    name: '20261102_162542_duplicate_check',
  },
  {
    up: migration_20261102_163417_contributor_spam.up,
    down: migration_20261102_163417_contributor_spam.down,
    name: '20261102_163417_contributor_spam',
  },
  {
    up: migration_20261102_163718_review_demo_flag.up,
    down: migration_20261102_163718_review_demo_flag.down,
    name: '20261102_163718_review_demo_flag'
  },
];
