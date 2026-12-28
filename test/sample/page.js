const APP = window.APP;
const box = document.getElementById('app');
box.addEventListener('click', () => { Store.add({ price: 2 }); draw(); });
function draw() { box.textContent = APP.total(Store.all()); }
