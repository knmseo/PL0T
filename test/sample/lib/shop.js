(function () {
  const APP = window.APP = window.APP || {};
  APP.total = function (list) { let sum = 0; for (const i of list) { if (i.price) sum += i.price; } return sum; };
})();
