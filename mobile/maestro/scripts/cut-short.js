// Two thirds of the planned time, as read on Today, such as "Run · 45 min · zone 2" or "Run · 1 h 05 · zone 2":
// at least half, so it still matches the Workout, and under four fifths, so TrainWise asks why it was cut short.
const hours = /(\d+) h (\d+)/.exec(DETAIL)
const minutes = /(\d+) min/.exec(DETAIL)
const planned = hours
  ? Number(hours[1]) * 60 + Number(hours[2])
  : Number(minutes ? minutes[1] : 45)
output.moving = String(Math.round(planned * 60 * (2 / 3)))
