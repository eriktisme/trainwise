# TrainWise - Product Brief

**Product discovery handoff | December 2026**

> **How to read this brief.**
> It is the product requirements baseline: what TrainWise is for, who it serves first, and what it must never do.
> It was written before the technical foundation, so two sections have since moved on.
> The technical decisions that section 17 leaves open are made, and the [README](README.md#the-stack-and-why) records them and why.
> Section 20 was addressed to the session that followed discovery; what still holds from it is that an important product or architectural decision is never made silently, but asked.
> Everything else stands as written.
> When code and this brief disagree, raise it rather than quietly following either.

## 1. Product vision

TrainWise is a personal, intelligent multi-sport endurance training companion.

Its purpose is to help an athlete plan, execute, track, analyse and continuously improve their training through a combination of structured training science, adaptive coaching and AI-powered insights.

TrainWise should understand the athlete as a whole, rather than treating running, cycling, strength training and recovery as independent activities.

It should answer five fundamental questions:

1. What should I train today?
2. Why should I do this particular workout?
3. How well am I progressing towards my goals?
4. Should my training plan change based on what has happened?
5. What can I do differently to become a better athlete?

**Core product philosophy:**

TrainWise should act like a knowledgeable personal coach.
It should be proactive, explain its reasoning, understand real-life constraints and allow the athlete to remain in control.

It should not simply be another activity tracker or training log.

---

## 2. Initial target athlete

The initial product is designed around one athlete: the founder/user.

The initial supported sports are:

- Running.
- Cycling.
- Strength training.
- Mobility and recovery.

The architecture should allow additional endurance sports later.

### Current athletic objectives

Two target events define the initial product requirements.

**Primary event: Rotterdam Marathon**

- Date: 11 April 2027.
- First marathon.
- Minimum target: Sub-4 hours.
- Stretch target: 3:20.
- Focus: Running endurance, marathon-specific fitness, running economy and sustainable progression.

**Secondary event: Mallorca 312**

- Date: 24 April 2027.
- Distance: 312 km.
- Target: Complete the event in approximately 12 hours.
- Focus: Long-duration endurance, climbing capacity, sustained effort and fuelling.

The events are only 13 days apart.

This creates a significant multi-event training challenge.

### Event prioritisation

Rotterdam is the primary event.

TrainWise should attempt to find the best preparation strategy for both events, using simulations to evaluate different approaches.

However, if preparing for Mallorca 312 compromises the Rotterdam objective, Rotterdam takes priority.

The system should explicitly communicate the trade-offs and risks.

---

## 3. Initial athlete baseline

The following data comes from the athlete's Strava statistics screenshots, captured on 6 December 2026.

### Running

Recent four-week averages:

- Distance: 25.8 km/week.
- Duration: 2h 31m/week.
- Activities: 3/week.
- Elevation: 157 m/week.

Performance benchmarks:

- 5K: 22:45.
- 10K: 46:59.
- Half marathon: 1:56:52.
- Total 2026 distance: 653.2 km.

### Cycling

Recent four-week averages:

- Distance: 115.9 km/week.
- Duration: 4h 12m/week.
- Activities: 2/week.
- Elevation: 1,029 m/week.

Performance benchmarks:

- Longest recent ride: 200.6 km.
- Biggest recorded climb: 515 m.
- 100 km: 3:28:26.
- 180 km: 7:40:08.
- Total 2026 distance: 5,378 km.

### Combined training

- Approximately 6h 43m per week.
- Approximately five activities per week.
- Potential additional training capacity: four hours per week.
- Potential total: approximately 10h 43m per week.

The athlete can accommodate double training days.

These are initial estimates, not permanent training constraints.
TrainWise should establish a more complete baseline after importing historical Intervals.icu data.

### Strength training

Currently performs one or two gym sessions per week.

TrainWise should incorporate these sessions into the overall training plan and account for their contribution to fatigue and recovery.

---

## 4. Core product capabilities

### 4.1 Adaptive training planning

TrainWise should maintain a continuously evolving season plan.

The system should support:

- Long-term training objectives.
- Periodisation.
- Base, build, peak and taper phases.
- Weekly training plans.
- Daily workout recommendations.
- Running and cycling training distribution.
- Strength and mobility sessions.
- Event-specific preparation.
- Training progression and milestones.

The plan should remain coherent while adapting to new information.

It should not behave like a fixed training programme.

### 4.2 Adaptive multi-sport coaching

Running and cycling must be managed as one connected training system.

TrainWise should consider:

- Training load from both sports.
- Combined fatigue.
- Recovery requirements.
- Sport-specific fitness.
- Event priorities.
- Training availability.
- Strength training.
- Upcoming key sessions.

The system should dynamically adjust the emphasis between sports.

For example, during marathon-specific preparation, running may receive greater priority while cycling maintains aerobic fitness.

After Rotterdam, the training emphasis can shift towards Mallorca 312, subject to appropriate recovery.

### 4.3 Workout generation

Use scientifically grounded workout templates with dynamic parameters.

TrainWise should be able to adjust:

- Duration.
- Intensity.
- Number of intervals.
- Recovery duration.
- Pace targets.
- Power targets.
- Heart-rate targets.
- Warm-up and cool-down.

Example running workout:

- 15-minute warm-up.
- 5 × 1 km intervals.
- 2-minute recovery periods.
- 10-minute cool-down.

Example cycling workout:

- 15-minute warm-up.
- 3 × 15-minute sustained efforts.
- 5-minute recovery periods.
- 10-minute cool-down.

These are illustrative structures, not prescribed workouts.

The workout generator should produce structured workouts that can be translated into provider-specific formats.

The AI must not invent arbitrary training sessions without validation by the deterministic training engine.

### 4.4 Workout execution and tracking

Completed workouts should be automatically imported through Intervals.icu.

TrainWise should:

1. Detect completed activities.
2. Match activities against planned workouts.
3. Compare planned versus actual performance.
4. Analyse workout execution.
5. Update the athlete profile.
6. Evaluate future training requirements.

Analysis should include:

- Duration.
- Distance.
- Pace.
- Heart rate.
- Power.
- Elevation.
- Interval execution.
- Training load.
- Performance consistency.

If an activity looks normal, update the training history without unnecessary interaction.

If something unusual happens, ask the athlete for additional context.

### 4.5 Intelligent workout feedback

TrainWise should avoid unnecessary questionnaires.

It should ask questions when additional information materially improves the analysis.

Examples:

- Was the workout harder than expected?
- Did you stop because of fatigue?
- Did you experience discomfort?
- Was the activity intentionally shortened?

The system should distinguish between objective performance data and subjective athlete feedback.

### 4.6 Performance analytics

Maintain an evolving athlete performance model.

Track:

- Training consistency.
- Weekly volume.
- Training distribution.
- Fitness progression.
- Threshold estimates.
- Heart-rate efficiency.
- Running pace progression.
- Cycling power progression.
- Training load.
- Fatigue.
- Recovery.
- Strengths and weaknesses.

Provide meaningful explanations rather than simply displaying charts.

### 4.7 Event readiness and forecasting

TrainWise should continuously evaluate preparation for both target events.

Provide three perspectives:

1. Current fitness: What could the athlete achieve today?
2. Projected performance: What is the likely outcome at the event based on the current trajectory?
3. Scenario simulation: How would alternative training strategies affect the outcome?

Forecasts should include:

- Estimated performance.
- Readiness.
- Confidence level.
- Data quality.
- Factors influencing the prediction.
- Remaining gaps.
- Suggested improvements.

Predictions must communicate uncertainty and must never be presented as guaranteed results.

---

## 5. Coaching intelligence architecture

A key architectural principle is separating deterministic training logic from AI capabilities.

### 5.1 Deterministic training engine

This is responsible for:

- Fitness and fatigue calculations.
- Training load.
- Training distribution.
- Periodisation.
- Workout generation.
- Recovery constraints.
- Training schedule optimisation.
- Event prioritisation.
- Training zone evaluation.
- Recommendation validation.

The training engine should be independently testable.

### 5.2 AI coaching layer

The AI layer provides:

- Conversational coaching.
- Explanation of recommendations.
- Interpretation of performance trends.
- Training discussions.
- Alternative workout suggestions.
- Scenario exploration.
- Proactive coaching insights.
- Contextual follow-up questions.

The AI should not independently override the deterministic engine's hard constraints.

### 5.3 Agent autonomy

TrainWise should eventually behave like an advanced agentic coach.

It can autonomously:

- Analyse incoming activities.
- Monitor fitness and fatigue.
- Detect potential issues.
- Identify training opportunities.
- Prepare recommendations.
- Simulate alternative training plans.
- Generate proposed workouts.

Athlete approval is required for consequential actions:

- Changing an approved training plan.
- Publishing workouts to Intervals.icu.
- Changing event objectives.
- Making meaningful changes to the athlete's training strategy.

The athlete remains in control.

---

## 6. Scheduling and real-life constraints

TrainWise must adapt training to the athlete's life.

### Recurring availability

Support:

- Preferred training days.
- Preferred training times.
- Available training hours.
- Double training days.
- Recovery days.
- Gym availability.

### Temporary availability

Support:

- Holidays.
- Work travel.
- Busy periods.
- Planned absences.
- Illness.
- Injury-related restrictions.
- Surgery and recovery periods.

The athlete can enter these manually, with optional calendar integration later.

### Known January 2027 interruption

The athlete has an operation scheduled in January 2027 and expects approximately two weeks without training during recovery.

TrainWise must:

- Represent this as a planned training interruption.
- Respect medical recovery guidance.
- Avoid scheduling workouts during the restricted period.
- Avoid compensating for missed sessions through increased volume afterwards.
- Resume training progressively, based on medical clearance and recovery guidance.

### Missed workouts

TrainWise should intelligently decide whether to:

- Skip.
- Replace.
- Reschedule.

It should evaluate the impact on the overall training strategy and explain its recommendation.

Never automatically cram missed sessions into the remaining week.

---

## 7. Recovery and athlete wellness

TrainWise should consider the whole athlete, not just completed workouts.

Monitor:

| Category       | Metrics                           |
| -------------- | --------------------------------- |
| Sleep          | Duration, quality and consistency |
| Cardiovascular | Resting HR and HRV trends         |
| Training       | Load, intensity and fatigue       |
| Physical       | Muscle soreness and discomfort    |
| Mental         | Stress, motivation and readiness  |
| Behavioural    | Consistency and recovery habits   |

Start with available Intervals.icu data and subjective feedback.

Garmin integration is a future capability.

### Daily check-ins

Use adaptive one-tap check-ins.

Normally, TrainWise should work automatically.

When more information is needed, request simple feedback about:

- Energy.
- Soreness.
- Motivation.
- Perceived readiness.

Ask follow-up questions only when necessary.

### Medical boundaries

TrainWise is a training companion, not a medical diagnostic tool.

It must:

- Avoid medical diagnoses.
- Recognise potential warning signs.
- Avoid encouraging training through possible injury.
- Recommend professional assessment when appropriate.
- Respect medical restrictions.
- Never allow performance objectives to override safety constraints.

---

## 8. Strength and mobility

The athlete currently performs one or two gym sessions per week.

TrainWise should incorporate adaptive strength and mobility training.

Areas include:

- Lower-body strength.
- Running durability.
- Cycling-specific muscular strength.
- Core stability.
- Mobility.
- Recovery.

Strength sessions should be programmed in relation to endurance training.

The system should consider their contribution to total fatigue and avoid placing demanding gym sessions where they compromise important endurance workouts.

---

## 9. Nutrition and endurance fuelling

Nutrition should focus on endurance performance rather than daily food tracking.

Included:

- Carbohydrate guidance for long workouts.
- Hydration recommendations.
- Electrolyte guidance.
- Pre-workout fuelling.
- Post-workout recovery nutrition.
- Race-day fuelling strategies.
- Event-specific fuelling preparation.

Explicitly excluded from the initial scope:

- Daily calorie tracking.
- Daily macronutrient tracking.
- Weighing food.
- Mandatory meal logging.

Guidance should be practical and easy to follow without weighing ingredients.

---

## 10. Training zones and performance data

TrainWise should progressively build a comprehensive athlete model.

Use available:

- Heart rate.
- Running pace.
- Cycling power.
- Threshold estimates.
- Training load.
- Perceived exertion.
- Recovery information.

### Training zones

Initially import existing zones from Intervals.icu.

Continuously evaluate whether there is sufficient evidence to recommend changes.

Occasionally suggest guided fitness tests when they materially improve accuracy.

Do not automatically change zones based on isolated measurements.

### Performance measurement

Use a progressive approach.

Start with available Intervals.icu data and improve the model as more information becomes available.

Avoid requiring frequent fitness tests or unnecessary manual data entry.

---

## 11. Integrations and data management

### Primary integration: Intervals.icu

Intervals.icu is the initial authoritative source for completed training data.

The first version should support:

- Historical activity import.
- Activity synchronisation.
- Training history.
- Training metrics.
- Training zones.
- Wellness data where available.
- Structured workout delivery where supported.

### Garmin

The athlete owns a Garmin watch.

Garmin integration is a future capability.

Potential use cases:

- Recovery metrics.
- Sleep.
- HRV.
- Resting heart rate.
- Additional activity information.
- Workout delivery.
- Live workout data where technically supported.

Do not assume that Garmin integration capabilities are available without validating the relevant APIs and permissions.

### Integration architecture

Use provider-independent interfaces.

The coaching engine must not depend directly on Intervals.icu or Garmin-specific data structures.

Create an internal representation for:

- Activities.
- Workouts.
- Training zones.
- Athlete metrics.
- Recovery metrics.

Intervals.icu should be the first implementation of the provider interfaces.

Future providers should be addable without rebuilding the coaching engine.

### Historical import

Import all available historical Intervals.icu data.

The initial import should include:

- Activities.
- Activity streams where available.
- Training load.
- Historical metrics.
- Training zones.
- Wellness data where available.

Requirements:

- Idempotent imports.
- Duplicate detection.
- Incremental synchronisation.
- Original data preservation.
- Provenance tracking.
- Handling of incomplete historical data.

### Synchronisation

Use hybrid synchronisation:

- Event-driven updates where supported.
- Scheduled background synchronisation.
- Manual refresh.

Include retry handling, exponential backoff, sync status and last successful synchronisation.

### Data quality

Trust Intervals.icu as the authoritative source.

Use intelligent data-quality management:

- Preserve original values.
- Validate incoming data.
- Detect missing information.
- Identify duplicates.
- Flag conflicts with secondary sources.
- Track provenance.
- Communicate uncertainty when important information is missing.

Do not unnecessarily second-guess trusted Intervals.icu data.

---

## 12. Workout delivery and live tracking

### Workout delivery

Start with Intervals.icu.

TrainWise should generate workouts using its own provider-independent workout representation.

The Intervals.icu adapter translates this representation into the provider's supported format.

Garmin and other delivery providers can be added later.

### Live tracking

Not an initial requirement.

Start with completed activity imports.

Build the workout player around the internal workout representation so live integrations can be added later.

Avoid duplicating activity recording unnecessarily.

### Workout presentation

The mobile experience should provide:

1. Simple workout overview.
2. Interactive workout player for structured sessions.
3. AI coach access for explanations, alternatives and feedback.

Keep easy workouts simple and structured interval sessions detailed.

---

## 13. Mobile application experience

The mobile application should use a hybrid dashboard-first interface.

### Main navigation

**1. Home**

- Today's recommended workout.
- Readiness.
- Daily overview.
- Weekly training progress.
- Upcoming events.
- Important coaching insights.

**2. Plan**

- Training calendar.
- Weekly and seasonal plans.
- Workout details.
- Event milestones.
- Availability management.

**3. Coach**

- Conversational AI coach.
- Ask questions about workouts.
- Discuss training decisions.
- Explore alternatives.
- Understand performance.

**4. Analytics**

- Fitness progression.
- Training load.
- Recovery.
- Running analytics.
- Cycling analytics.
- Event readiness.
- Performance forecasts.

### Design principles

- Mobile-first.
- Simple and intuitive.
- Minimal manual data entry.
- Clear visualisation of progress.
- Explanations behind recommendations.
- Avoid unnecessary notifications.
- Athlete remains in control.

### Notifications

The coach should be proactive.

Support:

- Daily training guidance.
- Meaningful recovery alerts.
- Performance insights.
- Important training milestones.
- Proposed plan changes.
- Upcoming event reminders.

Allow the athlete to configure frequency and preferences.

Avoid notification fatigue.

---

## 14. Route functionality

Explicitly excluded from the initial product scope.

TrainWise is not intended to be a route navigation or discovery application.

No initial requirements for:

- Route planning.
- GPS navigation.
- Route recommendations.
- Route discovery.

Focus on training prescription, performance and activity analysis.

---

## 15. Simulator environment

The simulator is a core development capability, not an afterthought.

Two distinct experiences are required.

### 15.1 Internal athlete simulation laboratory

Developer-oriented environment for generating and simulating synthetic athletes.

Capabilities:

- Generate synthetic athlete profiles.
- Define running and cycling abilities.
- Generate training histories.
- Simulate complete training seasons.
- Fast-forward through weeks and months.
- Simulate completed and missed workouts.
- Inject fatigue.
- Simulate holidays and interruptions.
- Simulate illness and recovery scenarios.
- Test different training strategies.
- Inspect coaching decisions.
- Compare algorithm versions.
- Replay identical scenarios for regression testing.

Synthetic athletes should have realistic characteristics, including fitness, fatigue, training history, zones and recovery patterns.

The simulator should support deterministic, reproducible scenarios.

### 15.2 Athlete-facing scenario planner

A simplified scenario simulator inside the mobile application.

Example questions:

- What if I increase cycling by two hours per week?
- What if I miss a week of training?
- What if I prioritise Rotterdam?
- What if I add another gym session?
- What happens if I reduce training volume?
- Can I realistically achieve both event goals?

The system should compare alternative scenarios and explain their consequences.

Scenario exploration must never silently change the actual training plan.

### Simulator validation

Simulated physiological outcomes are not proof of scientific validity.

The simulator should validate software behaviour and coaching logic.

Training models still need to be grounded in established training principles and eventually evaluated against real athlete data.

---

## 16. MVP and development philosophy

The complete product architecture should support the long-term vision.

However, implementation should happen progressively.

Do not build speculative infrastructure without a concrete requirement.

Every development phase should deliver a working, usable vertical slice.

Suggested progression:

### Phase 1 - Athlete foundation

- Mobile application foundation.
- Intervals.icu integration.
- Athlete profile.
- Historical activity import.
- Training dashboard.
- Basic performance analytics.

### Phase 2 - Training companion

- Training calendar.
- Availability management.
- Workout planning.
- Structured workout generation.
- Planned versus completed analysis.

### Phase 3 - Coaching foundation

- Deterministic training engine.
- Adaptive weekly planning.
- Training zones.
- Running and cycling load management.
- AI coaching interface.
- Intelligent workout feedback.

### Phase 4 - Recovery and intelligence

- Wellness tracking.
- Adaptive check-ins.
- Recovery analysis.
- Performance progression.
- Event readiness.

### Phase 5 - Simulation laboratory

- Synthetic athlete generation.
- Season simulation.
- Scenario injection.
- Coaching-engine evaluation.
- Reproducible regression scenarios.

### Phase 6 - Advanced coaching

- Advanced event forecasting.
- Multi-event optimisation.
- Agentic coaching.
- Athlete-facing scenario planning.
- Proactive coaching insights.

### Phase 7 - Additional integrations

- Garmin.
- Additional data providers.
- Additional workout delivery providers.

These phases are a proposed implementation sequence, not a requirement to delay all simulation work until Phase 5.
The simulator should support development and testing as early as useful.

---

## 17. Technical decisions intentionally left open

> Since made: see the [README](README.md#the-stack-and-why).
> Kept here as the brief's record of what it asked to be evaluated.

This product discovery session focused on product requirements.

The following decisions should be explored in a separate technical-design session:

- Mobile framework.
- Backend language and framework.
- Database.
- Hosting and deployment.
- Authentication.
- AI model and orchestration.
- Background job processing.
- Data ingestion architecture.
- Event-driven infrastructure.
- API design.
- Observability.
- Security.
- CI/CD.
- Testing strategy.
- Offline support.

Do not assume a particular technology stack.

Claude should evaluate alternatives against the product requirements before recommending an architecture.

---

## 18. Product principles and non-negotiables

1. Athlete remains in control of meaningful training changes.
2. Recommendations must be explainable.
3. Deterministic training logic is separate from AI interpretation.
4. Safety and recovery constraints take precedence over performance objectives.
5. Intervals.icu is the initial authoritative source for completed activities.
6. Running and cycling must be managed as one connected training system.
7. Training must adapt to real-life availability.
8. Missed workouts must never automatically create training overload.
9. Predictions must communicate uncertainty.
10. Synthetic data must be clearly distinguished from real athlete data.
11. The simulator must support reproducible testing.
12. The product should minimise unnecessary manual input.
13. Every implementation phase should deliver usable functionality.
14. Avoid speculative complexity.
15. The long-term architecture should allow additional sports and integrations.

---

## 19. What success looks like

TrainWise is successful when the athlete can:

- Open the app and understand what to train today.
- Understand why that workout is recommended.
- See how running and cycling contribute to their overall development.
- Automatically track completed workouts.
- Understand whether their performance is improving.
- Receive useful adaptations when life disrupts the plan.
- Monitor fatigue and recovery.
- Understand their readiness for upcoming events.
- Explore alternative training strategies.
- Have an intelligent conversation with their coach.
- Trust that the system prioritises long-term athletic development rather than simply increasing training volume.

### Initial success criteria

The first usable product should allow the athlete to connect Intervals.icu, import historical activities, see an athlete profile, receive explainable workout recommendations and track planned versus completed sessions.

It should provide genuine value before advanced AI agents and predictive modelling are introduced.

---

## 20. Instructions for the next Claude session

> Addressed to the session after discovery.
> What still holds: ask about an important product or architectural decision rather than making it silently.

Use this document as the product requirements baseline for TrainWise.

Do not immediately start implementing the application.

First:

1. Review the product vision and requirements.
2. Identify ambiguities, contradictions and missing decisions.
3. Challenge assumptions where necessary.
4. Identify technical and product risks.
5. Explore the appropriate technology options.
6. Discuss architecture trade-offs.
7. Develop a staged implementation roadmap.
8. Identify which requirements belong in the MVP and which can wait.

Continue the collaborative grilling process: ask one question at a time, challenge answers and maintain a record of decisions.

Do not silently make important product or architectural decisions.

The ultimate objective is to build a reliable, explainable and genuinely useful personal endurance training coach.

- **Product:** TrainWise
- **Repository:** trainwise
- **Initial focus:** Running + Cycling
- **Primary event:** Rotterdam Marathon, 11 April 2027
- **Secondary event:** Mallorca 312, 24 April 2027
