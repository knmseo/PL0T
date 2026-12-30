const { openHours } = require('../lib/hours.js');
if (openHours().some((hour) => hour.taken)) throw new Error('A full hour is listed');
console.log('ok');
