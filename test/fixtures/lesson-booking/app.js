const box = document.getElementById('hours');

function hourButton(hour) {
  const button = document.createElement('button');
  button.className = 'hour';
  button.innerHTML = `${hour.day} ${hour.time}<small>${hour.teacher}</small>`;
  return button;
}

function draw() {
  if (!box) return;
  for (const hour of openHours()) box.append(hourButton(hour));
}

draw();
