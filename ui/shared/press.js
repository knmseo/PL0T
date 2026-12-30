/* Buttons say what they do in a data attribute: data-newchat, data-open="page.js". Each panel has a table of them.
   press() runs the first one of the table that the button has, and tells whether there was one. with: what the table's functions get */
export function press(table, data, given) {
  const name = Object.keys(table).find((key) => key in data);
  if (name === undefined) return false;
  table[name](given);
  return true;
}
