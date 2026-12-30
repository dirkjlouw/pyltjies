// The rules of 301, 501 and Killer. Pure functions, shared by the phone and the server: a game is
// its setup plus a list of events, and the state is always rebuilt by replaying them. That makes
// undo trivial and lets the server check every result it is sent.
//
// Events:  { t: 'dart', n, m }  n is 0 (miss), 1 to 20 or 25; m is 1, 2 or 3 (25 only takes 1 or 2).
//          { t: 'total', total, opened, onDouble, darts }  a whole 301/501 visit typed as one number.
//          { t: 'end' }  stop a Killer game now: the higher score wins.
// Rules belong to each player (config.sides[i].rules), so the weaker player's doubles can count and
// the stronger player's not. 301/501: { doubleIn, doubleOut }. Killer: { countLow, countDead }.
// Killer has two sides. With 3 or 4 people, each player has a `team` (0 or 1): partners share marks and
// a score, and take turns. In Killer, state.sides are those two sides and state.players the people.

export const KILLER_NUMBERS = [20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10];
export const ALL_KILLER_ROWS = [...KILLER_NUMBERS, 'D', 'T', 'B'];
export const MARKS_TO_OPEN = 3;

// Three darts can't add up to these, so a typed total of one of them is a typo.
const IMPOSSIBLE_TOTALS = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);

export const dartLabel = ({ n, m }) => {
  if (n === 0) return 'Miss';
  if (n === 25) return m === 2 ? 'Inner bull' : 'Outer bull';
  return `${['', 'S', 'D', 'T'][m]}${n}`;
};

export const possibleTotal = (total) => Number.isInteger(total) && total >= 0 && total <= 180 && !IMPOSSIBLE_TOTALS.has(total);

function checkDart({ n, m }) {
  const validNumber = Number.isInteger(n) && (n === 0 || n === 25 || (n >= 1 && n <= 20));
  const validMultiplier = m === 1 || (n !== 0 && m === 2) || (n !== 0 && n !== 25 && m === 3);
  if (!validNumber || !validMultiplier) throw new Error('Not a real dart');
}

const noteBed = (side, visit) => {
  if (visit.length !== 3) return;
  const [a, b, c] = visit;
  if (a.n !== 0 && a.n === b.n && b.n === c.n && a.m === b.m && b.m === c.m) side.beds += 1;
  const singles = visit.every((dart) => dart.m === 1);
  if (singles && [...visit].map((dart) => dart.n).sort((x, y) => x - y).join() === '1,5,20') side.bedAndBreakfast += 1;
};

// ---- 301 and 501 ----

function x01Start(config) {
  return {
    game: 'x01',
    sides: config.sides.map((side) => ({
      remaining: config.start - (side.head || 0),
      opened: !side.rules?.doubleIn,
      points: 0, darts: 0, busts: 0, tons: 0, maxes: 0, beds: 0, bedAndBreakfast: 0, highVisit: 0,
    })),
    // Every finished visit per player, for the chalkboard: darts is empty when a total was typed.
    visits: config.sides.map(() => []),
    turn: 0, visit: [], visitPoints: 0, visitFrom: null, finished: false, winner: null, last: null,
  };
}

function x01NoteVisit(state, bust = false) {
  const { remaining } = state.sides[state.turn];
  state.visits[state.turn].push({ darts: [...state.visit], scored: state.visitPoints, left: remaining, bust });
}

function x01EndVisit(state, config, bust = false) {
  x01NoteVisit(state, bust);
  const side = state.sides[state.turn];
  side.highVisit = Math.max(side.highVisit, state.visitPoints);
  if (state.visitPoints >= 100) side.tons += 1;
  if (state.visitPoints === 180) side.maxes += 1;
  noteBed(side, state.visit);
  state.turn = (state.turn + 1) % config.sides.length;
  state.visit = [];
  state.visitPoints = 0;
  state.visitFrom = null;
}

function x01Bust(state, config, side) {
  side.remaining = state.visitFrom.remaining;
  side.opened = state.visitFrom.opened;
  side.points -= state.visitPoints;
  side.busts += 1;
  state.visitPoints = 0;
  state.last = { bust: true };
  x01EndVisit(state, config, true);
}

function x01Dart(state, config, dart) {
  const side = state.sides[state.turn];
  const { doubleOut } = config.sides[state.turn].rules ?? {};
  if (!state.visitFrom) state.visitFrom = { remaining: side.remaining, opened: side.opened };
  side.darts += 1;
  state.visit.push({ n: dart.n, m: dart.m });
  state.last = { dart };
  const isDouble = dart.m === 2;
  if (!side.opened && isDouble) side.opened = true;
  const value = side.opened ? dart.n * dart.m : 0;
  const after = side.remaining - value;
  if (after < 0 || (doubleOut && after === 1) || (after === 0 && doubleOut && !isDouble)) {
    x01Bust(state, config, side);
    return;
  }
  side.remaining = after;
  side.points += value;
  state.visitPoints += value;
  if (after === 0) {
    state.finished = true;
    state.winner = state.turn;
    side.highVisit = Math.max(side.highVisit, state.visitPoints);
    if (state.visitPoints >= 100) side.tons += 1;
    x01NoteVisit(state);
    return;
  }
  if (state.visit.length === 3) x01EndVisit(state, config);
}

function x01Total(state, config, event) {
  const { total } = event;
  if (!possibleTotal(total)) throw new Error('Not a possible three-dart total');
  if (state.visit.length) throw new Error('Finish the darts in this visit first');
  const side = state.sides[state.turn];
  const { doubleOut } = config.sides[state.turn].rules ?? {};
  state.visitFrom = { remaining: side.remaining, opened: side.opened };
  if (!side.opened && event.opened) side.opened = true;
  const value = side.opened ? total : 0;
  const after = side.remaining - value;
  const busted = after < 0 || (doubleOut && after === 1) || (after === 0 && doubleOut && !event.onDouble);
  const darts = after === 0 && !busted && [1, 2, 3].includes(event.darts) ? event.darts : 3;
  side.darts += darts;
  state.last = { total };
  if (busted) {
    x01Bust(state, config, side);
    return;
  }
  side.remaining = after;
  side.points += value;
  state.visitPoints = value;
  if (after === 0) {
    state.finished = true;
    state.winner = state.turn;
    side.highVisit = Math.max(side.highVisit, value);
    if (value >= 100) side.tons += 1;
    if (value === 180) side.maxes += 1;
    x01NoteVisit(state);
    return;
  }
  x01EndVisit(state, config);
}

// ---- Finishes for 301 and 501 ----

const ALL_DARTS = [
  ...Array.from({ length: 20 }, (_, index) => [1, 2, 3].map((m) => ({ n: index + 1, m }))).flat(),
  { n: 25, m: 1 }, { n: 25, m: 2 },
];
const worth = ({ n, m }) => n * m;

// How much we'd rather avoid each dart, our own ranking. Finishing doubles that halve down nicely come first,
// and the big trebles that everyone practises beat the odd ones.
const DOUBLE_COST = { 20: 0, 16: 0, 8: 0.3, 10: 0.4, 12: 0.4, 18: 0.4, 4: 0.6, 6: 0.7, 14: 0.7, 2: 1, 25: 2 };
const TREBLE_COST = { 20: 3, 19: 3.1, 18: 3.3, 17: 3.3 };
const setupCost = ({ n, m }) => {
  if (m === 1) return n === 25 ? 1.5 : 1;
  return m === 3 ? TREBLE_COST[n] ?? 3.6 : 4;
};

function finishRoutes(remaining, darts, doubleOut) {
  const routes = [];
  const extend = (left, route) => {
    for (const dart of ALL_DARTS) {
      const after = left - worth(dart);
      if (after === 0 && (!doubleOut || dart.m === 2)) routes.push([...route, dart]);
      else if (after > 0 && route.length + 1 < darts) {
        const previous = route.at(-1);
        // Setup darts work in any order, so keep one: biggest first.
        if (!previous || worth(previous) >= worth(dart)) extend(after, [...route, dart]);
      }
    }
  };
  extend(remaining, []);
  return routes;
}

function routeCost(route, doubleOut) {
  const setup = route.slice(0, -1).reduce((sum, dart) => sum + setupCost(dart), 0);
  const last = route.at(-1);
  if (!doubleOut) return setup + setupCost(last);
  // A bull to finish is as hard as throwing one more dart. Fewer darts always beats a nicer double.
  return (route.length + (last.n === 25 ? 1 : 0)) * 100 + setup + (DOUBLE_COST[last.n] ?? 1.3);
}

/**
 * Ways to finish from here with the darts left in this visit, best first: the usual route, a second one that
 * starts differently, and one with no trebles if there is one. Empty when it can't be done this visit.
 */
export function checkouts(remaining, darts, { doubleOut } = {}) {
  if (remaining < 1 || remaining > darts * 60) return [];
  const routes = finishRoutes(remaining, darts, doubleOut)
    .map((route) => ({ route, cost: routeCost(route, doubleOut) }))
    .sort((a, b) => a.cost - b.cost)
    .map(({ route }) => route);
  if (!routes.length) return [];
  const [best] = routes;
  if (best.length === 1) return [best];
  const same = (a, b) => a.n === b.n && a.m === b.m;
  if (!doubleOut) return [[...best].sort((a, b) => worth(b) - worth(a))]; // any order finishes, so one is enough
  const picked = [best];
  const second = routes.find((route) => route.length === best.length && !same(route[0], best[0]) && !same(route.at(-1), best.at(-1)));
  if (second) picked.push(second);
  const easy = (route) => route.slice(0, -1).every((dart) => dart.m === 1) && route.every((dart) => dart.n !== 25);
  if (!picked.some(easy)) {
    const simple = routes.find(easy);
    if (simple) picked.push(simple);
  }
  return picked;
}

/** How many darts a whole visit could have taken to finish from here. Empty when no visit can finish it. */
export function finishDarts(remaining, rules = {}) {
  return [1, 2, 3].filter((darts) => finishRoutes(remaining, darts, rules.doubleOut).length > 0);
}

// ---- Killer ----

export const rowOpen = (side, row) => (side.marks[row] ?? 0) >= MARKS_TO_OPEN;
export const rowDead = (state, row) => state.sides.every((side) => rowOpen(side, row));

export const teamOf = (config, index) => config.sides[index].team ?? index;

/**
 * Who throws when: the sides alternate. With 2 against 1 the players agree config.soloTurns: 2 means the
 * player alone throws after each opponent, and 1 means once a round, which handicaps a strong player.
 */
export function killerOrder(config) {
  const teams = [0, 1].map((team) => config.sides.flatMap((_, index) => (teamOf(config, index) === team ? [index] : [])));
  if (config.soloTurns === 1 && config.sides.length === 3) {
    const [pair, solo] = teams[0].length === 2 ? teams : [teams[1], teams[0]];
    return [pair[0], solo[0], pair[1]];
  }
  const rounds = Math.max(teams[0].length, teams[1].length);
  const order = [];
  for (let round = 0; round < rounds; round++) {
    for (const team of teams) order.push(team[round % team.length]);
  }
  return order;
}

function killerStart(config) {
  const order = killerOrder(config);
  const heads = [0, 1].map((team) => {
    const members = config.sides.filter((_, index) => teamOf(config, index) === team);
    return Math.round(members.reduce((sum, side) => sum + (side.head || 0), 0) / members.length);
  });
  return {
    game: 'killer',
    rows: ALL_KILLER_ROWS,
    sides: heads.map((head) => ({ marks: {}, score: head })),
    players: config.sides.map(() => ({ counted: 0, darts: 0, beds: 0, bedAndBreakfast: 0 })),
    order, position: 0, turn: order[0], team: teamOf(config, order[0]),
    visit: [], finished: false, winner: null, last: null,
  };
}

const bonusRow = (m) => (m === 2 ? 'D' : 'T');

/** What a number of marks on a row would do for a side right now, without changing anything. */
function markEffect(state, side, row, marks, each) {
  const added = Math.min(marks, MARKS_TO_OPEN - (side.marks[row] ?? 0));
  const spare = marks - added;
  const closedByAll = state.sides.every((other) => other === side || rowOpen(other, row));
  return { row, marks: added, spare, scored: spare > 0 && !closedByAll ? spare * each : 0 };
}

/** A double or treble of a live 10 to 20 can go on its own row or on D or T, as long as that row isn't dead. */
export function killerChoice(state, config, { n, m }) {
  if (m < 2 || n < 10 || n > 20) return false;
  return !rowDead(state, n) && !rowDead(state, bonusRow(m));
}

/** The two ways to place a dart that has a choice, with what each would do, for the buttons. */
export function killerOptions(state, config, { n, m }) {
  const side = state.sides[state.team];
  return [
    { to: 'row', ...markEffect(state, side, n, m, n) },
    { to: 'bonus', ...markEffect(state, side, bonusRow(m), 1, n * m) },
  ];
}

/** Which row a dart belongs on right now, how many marks it brings and what each spare mark scores. */
export function killerTarget(state, config, { n, m, to }) {
  const rules = config.sides[state.turn].rules ?? {};
  if (to === 'bonus') {
    if (!killerChoice(state, config, { n, m })) throw new Error('That dart has no choice of row');
    return { row: bonusRow(m), marks: 1, each: n * m };
  }
  if (n === 0) return null;
  if (n === 25) return { row: 'B', marks: m, each: 25 };
  if (n >= 10 && !rowDead(state, n)) return { row: n, marks: m, each: n };
  if (m === 1) return null;
  if (n >= 10 ? !rules.countDead : !rules.countLow) return null;
  return { row: bonusRow(m), marks: 1, each: n * m };
}

function killerDart(state, config, dart) {
  const side = state.sides[state.team];
  const player = state.players[state.turn];
  player.darts += 1;
  state.visit.push({ n: dart.n, m: dart.m });
  const target = killerTarget(state, config, dart);
  const numberDead = dart.n >= 10 && dart.n <= 20 && rowDead(state, dart.n);
  state.last = { dart, marks: 0, scored: 0, row: target?.row ?? null, why: target ? null : numberDead ? 'dead' : 'none' };
  if (target && !rowDead(state, target.row)) {
    const effect = markEffect(state, side, target.row, target.marks, target.each);
    side.marks[target.row] = (side.marks[target.row] ?? 0) + effect.marks;
    side.score += effect.scored;
    player.counted += effect.marks + (effect.scored > 0 ? effect.spare : 0);
    state.last.marks = effect.marks;
    state.last.scored = effect.scored;
  } else if (target) {
    state.last.why = 'dead';
  }
  const others = state.sides.filter((other) => other !== side);
  if (state.rows.every((row) => rowOpen(side, row)) && others.every((other) => side.score >= other.score)) {
    state.finished = true;
    state.winner = state.team;
    return;
  }
  if (state.visit.length === 3) {
    noteBed(player, state.visit);
    state.position = (state.position + 1) % state.order.length;
    state.turn = state.order[state.position];
    state.team = teamOf(config, state.turn);
    state.visit = [];
  }
}

function killerEnd(state) {
  const best = Math.max(...state.sides.map((side) => side.score));
  const leaders = state.sides.flatMap((side, index) => (side.score === best ? [index] : []));
  state.finished = true;
  state.winner = leaders.length === 1 ? leaders[0] : null;
}

// ---- Shared ----

export function replay(config, events) {
  const state = config.game === 'killer' ? killerStart(config) : x01Start(config);
  for (const event of events) {
    if (state.finished) throw new Error('The game is already over');
    if (event.t === 'dart') {
      checkDart(event);
      (config.game === 'killer' ? killerDart : x01Dart)(state, config, event);
    } else if (event.t === 'total' && config.game === 'x01') {
      x01Total(state, config, event);
    } else if (event.t === 'end' && config.game === 'killer') {
      killerEnd(state);
    } else {
      throw new Error('Not a valid event');
    }
  }
  return state;
}

/** The numbers stored for each player. `stat` drives the handicap: three-dart average or marks per round. */
export function summarize(config, state) {
  if (config.game === 'killer') {
    return state.players.map((player, index) => {
      const team = teamOf(config, index);
      const side = state.sides[team];
      return {
        name: config.sides[index].name, userId: config.sides[index].userId ?? null, head: config.sides[index].head || 0, team,
        darts: player.darts, won: state.winner === team, beds: player.beds, bedAndBreakfast: player.bedAndBreakfast,
        stat: player.darts ? Math.round((player.counted / player.darts) * 300) / 100 : 0,
        score: side.score, opened: state.rows.filter((row) => rowOpen(side, row)).length, rows: state.rows.length,
      };
    });
  }
  return state.sides.map((side, index) => ({
    name: config.sides[index].name, userId: config.sides[index].userId ?? null, head: config.sides[index].head || 0,
    darts: side.darts, won: state.winner === index, beds: side.beds, bedAndBreakfast: side.bedAndBreakfast,
    stat: side.darts ? Math.round((side.points / side.darts) * 300) / 100 : 0,
    remaining: side.remaining, busts: side.busts, tons: side.tons, maxes: side.maxes, highVisit: side.highVisit,
  }));
}
