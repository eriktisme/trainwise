# TrainWise

The words TrainWise uses for its own ideas, so that a conversation, the [product brief](PRODUCT.md), the app and the code all mean the same thing by them.

Each entry says what the word means.
Words in bold have their own entry.
The words after _Avoid_ are ones people often use for the same idea; use the bold word instead, so nobody has to guess whether two words mean two things.

## People

**Athlete**:
The person TrainWise coaches, who owns their **Workouts** and **Activities**.
_Avoid_: user, client, member

**Athlete Profile**:
What TrainWise currently knows about the **Athlete**'s abilities, such as their **Thresholds**, **Zones**, recent training, and the **Strong Point** and **Limiter** for each **Goal Event**, each with how sure it is.
_Avoid_: athlete model, performance model

**User**:
The identity a person signs in with, and nothing more.
Each **User** has exactly one **Athlete**.
_Avoid_: account, athlete

**Entitlement**:
The **Athlete**'s right to use all of TrainWise, and until when: from the free trial, a paid subscription, the grace period after a renewal could not be paid, or days TrainWise granted them.
An **Athlete** has access while their **Entitlement** is active, and an **Athlete** who never had one has none.
On screen it is called your subscription, the word the App Store uses.
_Avoid_: membership, licence, plan, since the plan is the **Season Plan**

**Offering**:
What the paywall sells an **Athlete**: the default one, or the first year offer for an **Athlete** who joined the waitlist before launch.
_Avoid_: offer, which is a store's discount, package, promotion

## Goals

**Goal Event**:
A dated occasion the **Athlete** trains towards, such as a marathon or a long sportive, with a **Priority**.
_Avoid_: event, race, target event, objective

**Priority**:
How much a **Goal Event** may shape training when it competes with another: A, B or C, with A winning.
_Avoid_: importance, rank

**Target**:
The result the **Athlete** aims for at a **Goal Event**, such as a finish time or simply finishing.
Each **Goal Event** has one minimum **Target** and may have a stretch **Target**.
_Avoid_: goal, A-goal, aim

**Course**:
What a **Goal Event** is raced over, as the **Athlete** gives it: its distance with how hilly it is, its course type, Flat, Rolling, Hilly or Mountainous, or its exact total climbing, which outweighs the type.
Its **Forecast** reads it; TrainWise plans no routes, so there is no map or route file.
_Avoid_: route, profile, track

**Race Week**:
The seven days before an A or B **Goal Event** and the day itself, when TrainWise gives the **Athlete** a **Pacing Plan**, what is left of the Taper and a **Fuelling Checklist**.
_Avoid_: race day, taper week, event week

**Pacing Plan**:
How to spread the effort of a **Goal Event** for one **Target**: a steady pace with the time every 5 km for a run, or the most effort in each hour for a ride, holding the first hours back.
It is built for finishing when the **Target** is simply to finish.
_Avoid_: race plan, pace chart, strategy

**Fuelling Checklist**:
The practical steps for eating and drinking before, during and after a **Goal Event**, set by how long it is likely to take, which the **Athlete** ticks off on the phone.
It is general endurance guidance, never weighing, calorie counting or dietary advice.
_Avoid_: nutrition plan, meal plan, diet

**Fuelling**:
What to eat and drink before, during and after a run or ride longer than an hour, which each such **Workout** carries, set by its planned minutes from the same table as the **Fuelling Checklist**, food first, such as a gel or a banana every 20 minutes and how many to take.
It is general endurance guidance, never weighing, calorie counting or dietary advice, and a shorter or strength **Workout** has none.
_Avoid_: nutrition, feeding plan

**Forecast**:
What the **Athlete** could likely do at a **Goal Event**, today and on its day if the **Season Plan** goes as planned, always as a range with how sure TrainWise is, what it rests on and what would most help.
It is never a single number or a promise, and it says how likely each **Target** is.
_Avoid_: prediction, projection, event readiness, race estimate

**Strong Point**:
What most helps the **Athlete** towards a **Goal Event**, judged by the **Training Engine** against what that **Goal Event** needs, such as a long run already as long as the distance needs.
Each **Goal Event** has at most one, and none until enough of the **Season Plan** is behind the **Athlete** to judge.
_Avoid_: strength, asset, since strength is a **Sport**

**Limiter**:
What holds a **Goal Event**'s **Forecast** back most, judged by the **Training Engine** against what that **Goal Event** needs, such as a long run shorter than the distance needs, with what would help.
Each **Goal Event** has at most one, and none when nothing falls short.
_Avoid_: weakness, weak point, gap

## Planning

**Season Plan**:
All the training the **Athlete** is meant to do towards their **Goal Events**, made of **Phases**.
It is what the **Athlete** accepts, and only a **Draft** or a **Proposal** they accept, or a **Workout Option** they choose themselves, changes it, from its first day on, so each past day keeps what the **Version** current then planned.
_Avoid_: plan, training plan, programme, schedule

**Version**:
One **Season Plan** exactly as the **Training Engine** made it, kept unchanged with what it was made from, so the **Athlete** can see what changed and when.
The **Version** the **Athlete** accepted last is their current **Season Plan**.
_Avoid_: revision, snapshot, copy

**Draft**:
A **Version** that waits for the **Athlete** to accept it, made when they ask for one or when something the **Season Plan** is built from changes, such as their **Goal Events**, **Availability**, **Interruptions** or **Thresholds**.
Where a **Proposal** changes part of the **Season Plan**, a **Draft** is the whole of it, made again.
A **Draft** made before another **Version** was accepted, or replaced by a newer **Draft**, can no longer be accepted.
The **Athlete** may decline a **Draft**: their **Season Plan** stays as it is, and what the **Draft** was made from stays saved but unplanned until their next change drafts again.
_Avoid_: candidate, pending plan, new plan

**Phase**:
A stretch of the **Season Plan** with one purpose: Base, Build, Peak, Taper or Recovery, made of **Weeks**.
_Avoid_: block, mesocycle, period

**Week**:
Seven days of a **Phase** and the **Workouts** planned in them.
_Avoid_: weekly plan, microcycle

**Kept Week**:
A **Week** in which the **Athlete** did at least about 80% of its planned **Training Load**, measured against the **Week** as accepted **Proposals** changed it.
Rest days and **Interruptions** count as kept, and so does a **Week** done far over plan, since it measures following the plan, not doing more.
_Avoid_: streak, completed week, compliance

**Weekly Review**:
The look back on a **Week** on the Monday morning after it, once it has been judged, with what it did for the **Goal Event** and whether it was a **Kept Week**, followed by a preview of the **Week** just begun.
It asks for nothing unless the next **Week** differs from the accepted **Season Plan**, and then only through a **Proposal**.
_Avoid_: weekly recap, weekly summary, check-in

**Milestone**:
A day in the **Season Plan** that marks progress towards a **Goal Event**, such as the first time the long run reaches its longest, or the start of a taper.
The app works them out from the **Season Plan**; they are not planned on their own.
_Avoid_: checkpoint, key session

**Anchor**:
The **Goal Event** a stretch of the **Season Plan** is built towards: an A event, or a B or C event after the last A.
_Avoid_: target event, key event, focus event

**Proposal**:
A change to the **Season Plan** that waits for the **Athlete** to accept or decline it, from moving one **Workout** to reshaping a **Phase**, or a new value for a **Threshold** that recent **Activities** show has likely moved.
One may change what the plan is built from too, such as taking a day out of an **Interruption** to move a **Workout** onto it, and then changes both together.
One is withdrawn when what it answers changes before the **Athlete** answers it, such as a **Missed Workout** done after all.
The **Athlete** accepts one, the word other training apps use; the code's commands still say approve.
_Avoid_: recommendation, suggestion, plan change; approve, to the **Athlete**

**Workout Option**:
One way the **Athlete** may change a **Workout** by hand, from today to the end of next **Week**: move it to another day of its **Week** or the next, put it on a day beside another **Workout**, swap days with another **Workout**, shorten it or make it easier.
The **Training Engine** checks each one first, so only those that break no rule are offered.
Choosing one changes the **Season Plan** at once, with no **Proposal** to accept, and the plan's history of changes shows it as the **Athlete**'s own; one the **Coach** prepares still waits as a **Proposal**.
_Avoid_: adjustment, alternative, change option

**Scenario**:
A "what if" explored on a copy of the **Season Plan**, which never changes the real one.
It may lead to a **Proposal**.
_Avoid_: simulation, alternative plan

**Availability**:
When and how much the **Athlete** can usually train: preferred days and times, hours per **Week**, double days and gym access.
Gym access says what equipment strength can use, not whether the **Athlete** wants strength; their **Chosen Sports** say that.
_Avoid_: schedule, capacity

**Chosen Sports**:
The **Sports** the **Athlete** wants their **Season Plan** to train: running, cycling or both, and whether strength and mobility go alongside.
The **Training Engine** plans only these, except that a **Goal Event** in a **Sport** left out brings that **Sport** back, and the **Draft** says so.
On screen it is called what you train.
_Avoid_: disciplines, sport selection, sport preferences, training sports

**Strength Focus**:
What the **Athlete**'s strength sessions train: the lower body, the legs and trunk that carry running and cycling, or the full body, which adds a push, a pull and a press.
It belongs with the **Chosen Sports**, matters only when strength is among them, and is lower body until the **Athlete** chooses otherwise.
The **Training Engine** builds every strength **Workout** for it, keeping the same days, minutes and **Training Load** either way.
_Avoid_: strength type, strength goal, split, program

**Interruption**:
A dated period that limits training below the **Athlete**'s **Availability**: a holiday, travel, a busy period of work, family or the rest of life, gear out of use, such as a bike in for repair, an illness, an injury or surgery.
An illness, injury or surgery may carry a **Restriction**; any other kind may name **Sports Still Possible**.
On screen it is called time off, a plainer word for the person reading it; code and the Coach's tools say Interruption.
The **Athlete** changes one themselves, or by accepting a **Proposal** the **Coach** drafted after they said they can train on one of its days after all, which takes that day out of it.
_Avoid_: absence, break, exception

**Sports Still Possible**:
The **Athlete**'s **Chosen Sports** they can still do during a holiday, travel, a busy period or gear out of use, such as running while their bike is in for repair.
The **Training Engine** plans only those **Sports** on its days, one session a day except when only gear is out, keeps hard sessions, long sessions and strength, and lets each **Sport** grow at most 10% over its busiest recent **Week**, dropping what does not fit.
When it names none, nothing is planned on those days.
_Avoid_: open sports, allowed sports, remaining sports

**Restriction**:
What the **Athlete** may still do during an illness, injury or surgery **Interruption**, or in the days after a **Pain Report**, from one closed list: no training, no running, easy only, or easy cycling only.
No **Goal Event** or **Target** overrides it.
_Avoid_: limitation, medical note

**Pain Report**:
What the **Athlete** says hurts: where, from a closed list, how much, mild, moderate or severe, and whether it changes how they move.
It is their own account, kept apart from what was measured, and TrainWise never names a diagnosis from it; the **Training Engine** turns it into a **Restriction** for the coming days and a **Proposal** that applies it.
_Avoid_: injury report, symptom, complaint, niggle

## Training

**Sport**:
The kind of training a **Workout** or **Activity** is: running, cycling, strength or mobility.
Every **Sport** adds to the same **Training Load**.
On screen running and cycling are called Run and Ride, the shorter words athletes use; code and the Coach's tools say running and cycling.
_Avoid_: discipline, activity type

**Workout Template**:
A reusable kind of **Workout**, such as threshold intervals, whose count, duration and intensity the **Training Engine** sets for a given day.
Every **Workout** comes from a **Workout Template**.
_Avoid_: preset, session type

**Threshold Test**:
A **Workout** that measures a **Threshold** under a set protocol, after a warm-up: a ride's 20 minutes as hard as the **Athlete** can hold, or a run's 30-minute time trial, whose last 20 minutes count.
TrainWise offers one in place of a hard session, as a **Proposal**, only when a **Threshold** has gone stale and recent **Activities** have not shown where it is, or when their rides have power but they have no threshold power yet; a matched one, completed and run hard, near the threshold heart rate, is enough on its own for a new value, which the **Athlete** still accepts.
_Avoid_: fitness test, since **Fitness** is something else; FTP test, ramp test

**Workout**:
A session the **Athlete** is meant to do on a given day, with its structure and intensity, as part of a **Week**.
_Avoid_: planned workout, session, training

**Exercise**:
One movement of a strength or mobility **Workout**, such as a back squat, a plank or a hamstring stretch, with its sets, the reps or time of each, the rest between them and the weight to lift, if it takes one.
A strength **Activity** keeps its **Exercises** too, as the **Athlete** did them: each set's reps or time and the weight lifted, warm-ups told apart.
_Avoid_: movement, lift, drill

**Exercise List**:
The exercises the **Athlete** has in Hevy, its built-in ones and those they made themselves, which a strength **Workout** may use beside TrainWise's own catalogue.
One TrainWise has no rule for takes its sets, reps and rest from the closest catalogue **Exercise**.
_Avoid_: exercise library, exercise templates, exercise database

**Exercise Change**:
The **Athlete**'s own change to the **Exercises** of one strength **Workout**: other sets or reps within the range each **Exercise**'s rule sets, a swap for one from their **Exercise List**, or another order.
It changes no **Season Plan Version**: it lies over the **Workout** while the **Exercises** it was made from are still planned, and a **Draft** that plans them otherwise drops it.
Unlike a **Proposal**, it waits for nobody, since the **Athlete** made it.
_Avoid_: edit, customisation, override

**Exercise Mark**:
Whether the **Athlete** likes or avoids an exercise of their **Exercise List**, one or the other.
The **Training Engine** puts each liked one in place of its closest catalogue **Exercise** and never plans an avoided one; with Hevy disconnected, the marks are kept but plan nothing.
On screen it is your exercises.
_Avoid_: favourite, blacklist, exercise preference

**Activity**:
A session the **Athlete** actually did, recorded by a device and imported from a **Provider**.
It may match a **Workout**, or have none.
_Avoid_: completed workout, ride, run, session

**Match**:
The pairing of an **Activity** with the **Workout** it carried out, found by their day, **Sport**, duration and structure, with how the two compare step by step.
_Avoid_: link, pairing

**Race**:
An **Activity** the **Athlete** raced: one that carried out a **Goal Event**, or that the **Provider** marks a race.
Each says how the **Athlete** races against how they train, which every later **Forecast** in its **Sport** takes in.
The **Goal Event** is the dated occasion; the **Race** is what the **Athlete** did there, or at any other race.
_Avoid_: result, competition, event

**Best Effort**:
The fastest an **Activity** covered one of a set of distances, such as 10 km in 46:12 inside a longer run, or the most power it held for one of a set of durations, such as 280 W for 20 minutes.
The **Athlete**'s bests are the best of their **Best Efforts** over the last 12 months, from races and training alike.
One past what any person has done, such as from a GPS glitch, never counts, and the **Athlete** may hide one of an **Activity**'s **Best Efforts**, or all of them, from their bests without changing anything else about it.
_Avoid_: PR, PB, personal record, record

**Unmatched Activity**:
An **Activity** on a day the **Season Plan** covers that matches no **Workout**, which waits for the **Athlete** to say what it was: done in place of a **Workout**, extra training, or not training at all.
_Avoid_: unknown activity, unplanned activity

**Activity Question**:
The one question TrainWise asks about an **Activity** that departed from its **Workout** in a way only the **Athlete** can explain, such as cut short or a heart rate well above the pace, answered from a closed list and waiting only a few days.
Most **Activities** get none, and none gets two.
The answer is the **Athlete**'s own account, kept apart from what was measured; "it hurt" becomes a **Pain Report**.
_Avoid_: survey, questionnaire, follow-up, feedback form

**Missed Workout**:
A **Workout** with no matching **Activity**, as opposed to one that is completed or partly completed.
_Avoid_: skipped workout, failed workout

**Resolution**:
How the **Coach** answers a **Missed Workout**: skip it, replace it or reschedule it.
A **Resolution** that changes the **Season Plan** is a **Proposal**: a hard or long session rescheduled, or replaced by its shorter version, in place of a later easy session of its Week, never added on top of it.
_Avoid_: fix, adjustment, catch-up

## Condition

**Training Load**:
How much an **Activity** stressed the **Athlete**, combining its duration and intensity across every sport.
_Avoid_: TSS (training stress score), volume

**Fitness**:
The **Training Load** the **Athlete** has built up over the last several weeks, which rises slowly with steady training.
_Avoid_: CTL, chronic training load

**Fatigue**:
The **Training Load** of the last week or so, which rises quickly after hard days and fades with rest.
_Avoid_: ATL, acute training load, tiredness

**Form**:
**Fitness** minus **Fatigue**: positive when the **Athlete** is fresh, negative after a hard block.
_Avoid_: TSB, freshness

**Threshold**:
The hardest effort the **Athlete** can sustain in a **Sport**, as a pace, a power or a heart rate.
TrainWise changes it only through a **Proposal**, never from one **Activity** alone; the **Athlete** may change it at their **Provider**, which TrainWise follows.
_Avoid_: FTP (functional threshold power), LTHR (lactate threshold heart rate), max

**Zone**:
A band of intensity, set as a share of a **Threshold**, that a **Workout** targets and an **Activity** is measured in.
_Avoid_: level, intensity band

**Time in Zones**:
How long an **Activity** spent in each of the **Athlete**'s **Zones**, each **Zone** counted easy, steady or hard as the **Season Plan**'s own intensities are.
_Avoid_: TiZ, zone distribution, polarisation

**Check-in**:
The **Athlete**'s quick answer about how they feel today against how they usually do, about energy, soreness, motivation or perceived readiness, asked at most once a day and only when the answer could move today's **Readiness**, on a day with a hard or long **Workout**.
Each answer becomes a part of that day's **Readiness**; soreness that hurts becomes a **Pain Report**.
_Avoid_: questionnaire, survey, wellness log, daily check

**Perceived Effort**:
How hard the **Athlete** says an **Activity** felt, from 1, very easy, to 10, the hardest they could, kept as their own view apart from what was measured.
On screen it is asked as "How hard did it feel?".
_Avoid_: RPE, rating, difficulty, feel

**Wellness**:
What the **Athlete**'s body says each day about how they recovered, as their watch or another device records it: how long and how well they slept, their resting heart rate and their heart-rate variability, each kept with the **Provider** it came from.
_Avoid_: recovery data, health data, biometrics, wellness log

**Readiness**:
The judgement of how ready the **Athlete** is to train today, and only today, combining **Form**, **Check-ins** and **Wellness**, each set against its **Usual Range**.
It is one of three words, ready, go easier or easy only, never a score, and says when there is too little to judge rather than guessing.
When it says go easier or easy only on a day with a hard or long **Workout**, TrainWise offers an easier version of that day as a **Proposal**.
How a **Goal Event** will likely go is its **Forecast**, not its **Readiness**.
_Avoid_: form, recovery score, readiness score

**Usual Range**:
What is normal for this **Athlete** for one part of **Readiness**, such as their resting heart rate, worked out from their own recent days rather than from other people's, from one **Provider** only; when two can each judge a morning, Intervals.icu's is used.
_Avoid_: baseline, normal range, norm

**Disagreement**:
Two **Providers**' values of the same **Wellness** measure and day that sit too far apart to be two devices measuring the same night a little differently, such as nights more than an hour apart or resting heart rates more than 5 beats apart.
**Readiness** still reads the first **Provider**'s value and says the other's beside it, rather than silently choosing.
_Avoid_: conflict, mismatch, discrepancy

## Coaching

**Training Engine**:
The rules-based part of TrainWise that calculates **Training Load**, builds and checks **Workouts** and **Season Plans**, and enforces safety limits.
_Avoid_: algorithm, planner, engine

**Coach**:
The AI the **Athlete** talks to, which explains, suggests and asks, but never overrides the **Training Engine**.
_Avoid_: assistant, chatbot, AI

**Conversation**:
One thread of messages between the **Athlete** and the **Coach**, each message kept with the **Coach**'s answer and the tools it used to answer, until the **Athlete** deletes the Conversation or erases their account.
The **Athlete** may pin a Conversation to the top of their list, or archive it out of the list until they send it a new message.
Deleting one erases its messages everywhere, but not the **Proposals** or **Pain Reports** made in it.
_Avoid_: chat, thread, session

**Coach Settings**:
What the **Athlete** chose about how the **Coach** reaches them and what it may do unasked: which **Notifications** they get and when, the daily reminder, quiet hours, and whether it looks at their **Activities** and prepares **Proposals** on its own.
Changing the **Season Plan**, sending **Workouts** and changing **Goal Events** always wait for the **Athlete**, so none of them is a setting.
_Avoid_: preferences, autonomy, permissions

**Spend Cap**:
The most TrainWise spends on the **Coach**'s calls to the model for one **Athlete** in a calendar month; past it, the **Coach** says so instead of answering, until the next month.
The owner may raise it for one **Athlete** for the current month.
_Avoid_: quota, budget, credits

**Insight**:
Something the **Coach** noticed that the **Athlete** should know, such as rising **Fatigue** or a **Threshold** that may have moved.
It is raised once and kept until what it noticed has passed or the **Athlete** dismisses it, and may point at the **Proposal** that would answer it.
It reaches the **Athlete** in one **Notification** of its own, or, while the **Proposal** it points at waits, in that **Proposal**'s.
_Avoid_: alert, tip, observation

**Win**:
An **Insight** that says something went well, such as a **Threshold** that moved up, a **Forecast** reaching its **Target**, a **Milestone** reached, a **Phase** completed or a new best.
It marks progress the **Athlete** made, never how much they trained.
_Avoid_: achievement, badge, positive insight

**Workout Review**:
A short note the **Coach** writes on its own about one finished **Workout** whose **Activity** stood out, such as cut short, well off its targets or far harder than planned, read against what the **Athlete** said about it.
Most finished **Workouts** get none, and none gets two: it is written once the **Activity** is matched, after any **Activity Question** is answered or has expired, and changed once more if the **Perceived Effort** given later changes what it says.
It may point at one **Proposal**, and it waits for the **Athlete** beside the **Insights** until read or dismissed, then stays with the **Activity**.
_Avoid_: workout insight, workout summary, analysis, feedback

**Notification**:
How an **Insight**, a **Workout Review**, a **Proposal** or a reminder reaches the **Athlete** when the app is closed.
_Avoid_: alert, push, message

## Data

**Provider**:
A service or store outside TrainWise that holds the **Athlete**'s data or receives their **Workouts**: Intervals.icu first, and later the phone's own health store, Apple Health or Health Connect.
Everything imported keeps which **Provider** it came from.
_Avoid_: integration, source, platform

**Connection**:
The **Athlete**'s permission for TrainWise to read their data at a **Provider**, and to send it their **Workouts**, which they give at the **Provider** and can take back at any time.
Without one, nothing is imported from that **Provider** and nothing is sent to it.
A **Connection** is lost once the **Provider** stops accepting it, such as after the **Athlete** removed TrainWise there: nothing more is read or sent until they connect again.
_Avoid_: link, authorization, account

**Import**:
The first full copy of everything a **Provider** holds for the **Athlete**, history included.
Running it again never creates duplicates.
_Avoid_: backfill, historical sync, migration

**Sync**:
Every later copy of what changed at a **Provider** since the last one, whether the **Provider** announced it, a schedule ran it or the **Athlete** asked for it.
Like an **Import**, it is safe to repeat.
_Avoid_: refresh, pull

**Delivery**:
One **Workout** or **Goal Event** sent to a **Provider**, so the **Athlete** finds it on their watch or in Hevy, and whether it got there.
Only the accepted **Season Plan** is sent: the coming days' runs, rides and **Goal Events** to Intervals.icu, a **Goal Event** as a race of its **Priority**, and the next two strength **Workouts** to Hevy once the **Athlete** connected it.
Without Hevy, strength stays in the app.
Sending it again updates the same **Workout** there rather than adding another.
Where a **Sync** brings data into TrainWise, a **Delivery** takes a **Workout** out of it.
_Avoid_: push, export, upload, sync

**Update**:
The phone copying from TrainWise everything that changed for the **Athlete** since its last **Update**, so its screens show the latest and still open with no signal.
Each screen says when the last one finished.
Where a **Sync** brings data into TrainWise from a **Provider**, an **Update** brings it from TrainWise to the phone.
_Avoid_: sync, refresh, pull, fetch

**Command**:
One change the **Athlete** made on the phone, such as adding a **Goal Event**, saved there at once and sent to TrainWise once there is signal, where it is accepted or refused with a reason.
Where an **Update** brings TrainWise's changes to the phone, a **Command** carries the **Athlete**'s change to TrainWise.
On screen it is called a change, a plainer word for the person reading it; code says Command.
_Avoid_: sync, mutation, write, upload, edit

**Export**:
A copy of the **Athlete**'s own training story for a range of **Weeks**, as one file: each **Weekly Review** and whether it was a **Kept Week**, every **Proposal** with its answer, each **Goal Event**'s **Forecast** week by week, and the **Activities** TrainWise counted.
Making one changes nothing.
_Avoid_: download, backup, dump, report

**Data Copy**:
Everything TrainWise keeps about the **Athlete**, as one file they download from the account menu: every record as it is kept, without the keys to their other accounts.
Where an **Export** tells the training story of a range of **Weeks**, a **Data Copy** leaves nothing out to read more easily.
On screen it is Download everything, on Export your data.
_Avoid_: export, backup, dump, archive

**Export Token**:
A personal key the **Athlete** makes on the phone so a script of their own can fetch their **Export** without signing in.
It can read the **Export** and nothing else, lasts 90 days unless renewed, and is deleted at any time; TrainWise keeps only a fingerprint of it, so it is shown once, and when it last fetched the **Export**, so a use the **Athlete** does not recognise shows.
_Avoid_: API key, access token, password

**Tracking Choice**:
Whether the **Athlete** lets TrainWise track them, as they set it on their iPhone: allowed, denied, or never asked.
TrainWise sends nothing about them to its product analytics, from the phone or from TrainWise itself, while it is denied, and TrainWise sends nothing until the phone has said.
_Avoid_: consent, tracking permission, ATT status

**Operator**:
A person at TrainWise who answers support questions in the console, known by the email they sign in with, never an **Athlete** or a User.
_Avoid_: admin, agent, support user

**Audit Line**:
One entry in the audit log: which **Operator** looked at an **Athlete** or acted for them, when, what they did, why, from a closed list, and for which ticket.
It is never changed or deleted; erasing the **Athlete** moves it to a random ID that points to no one.
_Avoid_: log entry, event, trace

**Ticket**:
One question sent to support by email, with every email that belongs to it and every reply: open, waiting on the **Athlete**, or closed.
Its number is what an **Audit Line** gives as the reason.
It names the **Athlete** whose address it came from, if any, which does not prove who wrote it.
_Avoid_: case, conversation, request, issue

**Synthetic Athlete**:
A made-up **Athlete** generated for testing, kept apart from real **Athletes** and never shown as one.
_Avoid_: test user, fake athlete, persona

**Simulation**:
A reproducible run of a **Synthetic Athlete**'s season, for testing the **Training Engine** and the **Coach**.
_Avoid_: scenario, replay
