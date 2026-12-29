# Downloading everything

An athlete can take [everything TrainWise keeps about them](../../../backend/domain/data-copy/README.md) as one file, the Data Copy, connected to Intervals.icu or not.

- **Its pieces go straight to a file**, since years of training do not fit in the app's memory.
- **Only a whole one is shared**, which its last piece shows.
- **The file is gone once the share sheet closes**, and at the next launch if the app was closed under it, as the Export's is.

Test: `never shares a copy that was cut short, and removes what arrived`.
