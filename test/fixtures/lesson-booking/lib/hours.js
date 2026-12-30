// The open hours of every teacher
function openHours(teacher) {
  const free = store.hours.filter((hour) => !hour.taken);
  if (!teacher) return free;
  return free.filter((hour) => hour.teacher === teacher);
}

function countOpen() {
  let total = 0;
  for (const hour of openHours()) total += 1;
  return total;
}
if (typeof module !== 'undefined') { Object.assign(globalThis, require('./store.js')); module.exports = { openHours, countOpen }; }
