import type { PublicSpotifyPlayer } from "@liam-frost/shared";
import { useEffect, useState } from "react";

import { apiFetchEnabled, apiUrl } from "../lib/api";
/** One request per page load: the dock and the collection's play buttons share it. */
let loading: Promise<PublicSpotifyPlayer | null> | null = null;

function loadPlayer() {
  loading ??= fetch(apiUrl("/api/spotify/player"))
    .then((response) => {
      if (!response.ok) throw new Error(`Failed to load the Spotify player: ${response.status}`);
      return response.json() as Promise<PublicSpotifyPlayer>;
    })
    .catch(() => null);
  return loading;
}

/** The Spotify player's settings and tracks; null while loading or when the player is turned off. */
export function useSpotifyPlayer() {
  const [player, setPlayer] = useState<PublicSpotifyPlayer | null>(null);

  useEffect(() => {
    if (!apiFetchEnabled) return;
    let current = true;
    void loadPlayer().then((data) => {
      if (current) setPlayer(data);
    });
    return () => {
      current = false;
    };
  }, []);

  if (!player?.enabled) return null;
  return (player.mode === "embed" ? Boolean(player.embedUrl) : player.tracks.length > 0)
    ? player
    : null;
}
