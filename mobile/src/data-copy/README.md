# Downloading everything

An athlete can take [everything TrainWise keeps about them](../../../backend/domain/data-copy/README.md) as one file, the Data Copy, from Export your data, connected to Intervals.icu or not.

- **Its pieces go straight to a file**, since years of training do not fit in the app's memory.
- **Only a whole one is shared**, which its last piece shows.
  Test: `never shares a copy that was cut short, and removes what arrived`.
- **The app makes one file at a time**, this or the Export, and goes on when its screen is left.
  The share sheet then opens over whatever they look at: they asked for it a moment ago, and keeping their health data on the phone until they come back would be worse.
  It never opens once they signed out.
  Tests: `runs one at a time, and a screen opened meanwhile sees it until it is over` and `shares nothing of a User who signed out, and leaves the next one’s download alone`.
- **The file is gone once the share sheet closes**, and at the next launch if the app was closed under it, as the Export's is.
