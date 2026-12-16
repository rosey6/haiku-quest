'use strict';
const registry = require('../src/challenges');

// Bonne réponse de l'épreuve en cours d'un joueur, recalculée avec la solution de référence de l'épreuve.
function solution(game, player, id = 'algo-1') {
  const d = game.requestChallenge(player, id).data;
  return registry.byId.get(id).solve(JSON.parse(JSON.stringify(d.data)), player.difficulty);
}
module.exports = { solution };
