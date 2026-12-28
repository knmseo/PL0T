/* Keeps the cart. */
(function (root) {
  let items = [];
  function add(x) { items.push(x); }
  function all() { return items; }
  root.Store = { add, all };
})(typeof self !== 'undefined' ? self : this);
