import { playerRatingLabel } from "@/lib/player-fields";
import type { Player } from "@/lib/types";

export function PlayerRating({ player }: { player: Player }) {
  const label = playerRatingLabel(player);
  return label && (
    <span className="player-rating" role="img" aria-label={label}>
      <span aria-hidden="true">{"★".repeat(player.rating ?? 0)}</span>{" "}
      <span>({player.rating})</span>
    </span>
  );
}
