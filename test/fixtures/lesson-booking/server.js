const http = require('http');
const { openHours } = require('./lib/hours.js');

const routes = {
  '/api/hours': () => openHours(),
};

http.createServer((req, res) => {
  const answer = routes[req.url];
  res.end(JSON.stringify(answer ? answer() : null));
}).listen(3000);
