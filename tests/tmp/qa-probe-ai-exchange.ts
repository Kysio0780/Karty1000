import { chooseAIAction, createGame, gameReducer } from '../../src/game';

for (let i = 0; i < 5; i++) {
  let state = createGame();
  state = gameReducer(state, { type: 'PASS', player: 0 });
  state = gameReducer(state, { type: 'PASS', player: 1 });
  state = gameReducer(state, { type: 'TAKE_TALON', player: 2 });
  const invalid = gameReducer(state, {
    type: 'EXCHANGE',
    player: 2,
    cards: [state.hands[2][0].id, state.hands[2][0].id],
  });
  const action = chooseAIAction(invalid);
  const next = gameReducer(invalid, action!);
  console.log(i, 'action:', action?.type, 'lengths:', next.hands.map((h) => h.length).join(','));
}
