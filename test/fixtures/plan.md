pl0t 1 | Let people reserve a lesson without calling
part p1 | Data
step s1 done | Store the open hours
about | One table holds every hour a teacher is free, so the page and the admin read the same thing.
check | Adding an hour shows it after a reload
new a1 lib/hours.js | keeps the open hours | the page and the admin both need them
fn a2 lib/hours.js#openHours(teacher) > hours | lists the free hours of one teacher | only free hours should be shown
test a3 npm test | proves full hours are left out | a double booking is the worst mistake here
step s2 | Reserve one safely
about | Two people can press the button at the same moment.
check | Pressing twice makes one booking
fn a4 lib/hours.js#reserve(hour, phone) > booking | takes the hour and saves the booking | it has to happen in one go, or two people get the same hour
pick a5 Phone number instead of an account | says who booked | making an account loses people, and the teacher calls anyway
edit a6 server.js#routes | lets the page call reserve | the page can't write to the data itself
test a7 node test/reserve.js | sends two requests at once | this is hard to try by hand
part p2 | The page
step s3 | Show the hours
check | It works on a phone
new a8 pages/reserve.html | the page people open | the front page is full already
fn a9 pages/reserve.js#showHours(hours) | draws a button for each hour | a tap is quicker than a calendar
edit a10 look.css | makes the buttons easy to tap | most people come from a phone
edit a11 index.html#nav | links to the new page | nobody finds it otherwise
step s4 | Confirm it
fn a12 pages/reserve.js#confirm(booking) | shows the day and the phone number | people check for typing mistakes
ask a13 Send a text message too? | decides if we need a paid service | it costs a little for each message
pass a2.hours > a9.hours
pass a4.booking > a12.booking
wire a8 > a10
