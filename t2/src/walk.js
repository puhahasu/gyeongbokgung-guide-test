// The virtual visit (?walk=1): try the guide without being at the palace, in seconds. The buttons put a
// simulated visitor straight in front of a building and its guide opens at once, with no walk and no wait,
// so one place after another can be tested quickly. Judging which building it is stays the app's own; the
// 3 s wait before a guide opens is left out here and can be seen in ?preview=1.

// Metres, x east, y north.
export const WALK = {
  start: [-7, -525], // the square before the palace, where nothing opens
  stops: [
    { building: 'gwanghwamun', point: [-7, -462] }, // the terrace before the gate
    { building: 'heungnyemun', point: [0, -345] }, // the yard before the second gate
    { building: 'geunjeongmun', point: [4, -255] }, // the yard before the throne hall's gate
    { building: 'geunjeongjeon', point: [8, -182] }, // the yard before the hall
  ],
};
