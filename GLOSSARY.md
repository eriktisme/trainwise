# TrainWise

The language of TrainWise, a personal multi-sport endurance training coach.
Each term means one thing, in conversation, in [`PRODUCT.md`](PRODUCT.md) and in the code.

## People

**Athlete**:
The person TrainWise coaches, who owns their **Workouts** and **Activities**.
_Avoid_: user, client, member

**User**:
The identity a person signs in with, and nothing more.
Each **User** has exactly one **Athlete**.
_Avoid_: account, athlete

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

## Planning

**Season Plan**:
All the training the **Athlete** is meant to do towards their **Goal Events**, made of **Phases**.
It is what the **Athlete** approves, and only a **Proposal** they accept changes it.
_Avoid_: plan, training plan, programme, schedule

**Phase**:
A stretch of the **Season Plan** with one purpose: Base, Build, Peak, Taper or Recovery, made of **Weeks**.
_Avoid_: block, mesocycle, period

**Week**:
Seven days of a **Phase** and the **Workouts** planned in them.
_Avoid_: weekly plan, microcycle

**Proposal**:
A change to the **Season Plan** that waits for the **Athlete**'s approval, from moving one **Workout** to reshaping a **Phase**.
_Avoid_: recommendation, suggestion, plan change

**Scenario**:
A "what if" explored on a copy of the **Season Plan**, which never changes the real one.
It may lead to a **Proposal**.
_Avoid_: simulation, alternative plan

## Training

**Workout**:
A session the **Athlete** is meant to do on a given day, with its structure and intensity, as part of a **Week**.
_Avoid_: planned workout, session, training

**Activity**:
A session the **Athlete** actually did, recorded by a device and imported from a provider such as Intervals.icu.
It may match a **Workout**, or have none.
_Avoid_: completed workout, ride, run, session
