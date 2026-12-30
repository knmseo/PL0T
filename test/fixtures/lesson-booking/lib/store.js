const store = {
  hours: [
    { id: 1, day: '월', time: '16:00', teacher: '김하늘', taken: false },
    { id: 2, day: '월', time: '17:00', teacher: '김하늘', taken: true },
    { id: 3, day: '화', time: '15:30', teacher: '이도윤', taken: false },
    { id: 4, day: '수', time: '18:00', teacher: '이도윤', taken: false },
    { id: 5, day: '목', time: '16:30', teacher: '김하늘', taken: false },
    { id: 6, day: '금', time: '19:00', teacher: '이도윤', taken: false },
  ],
  bookings: [],
};
function save(kind, item) { store[kind].push(item); return item; }
if (typeof module !== 'undefined') module.exports = { store, save };
