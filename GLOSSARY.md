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

## Training

**Workout**:
A session the **Athlete** is meant to do, with its structure and targets.
_Avoid_: planned workout, session, training

**Activity**:
A session the **Athlete** actually did, recorded by a device and imported from a provider such as Intervals.icu.
It may match a **Workout**, or have none.
_Avoid_: completed workout, ride, run, session
