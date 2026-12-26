import type { Gender, State } from "./types.ts";

export function drawTimeLeft(state: State, gender: Gender, serverNow: number) {
  const competition = state.competitions.find((c) => c.id === gender);
  const animation = competition?.drawAnimation;
  return animation && animation.playerId === competition?.currentPlayerId
    ? Math.max(0, animation.revealsAt - serverNow)
    : 0;
}
