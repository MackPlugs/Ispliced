type PlayerStatus = {
  uuid: string | null;
  playing: boolean;
};

let status: PlayerStatus = { uuid: null, playing: false };
const listeners = new Set<() => void>();

/** Track/play state for rows, outside the full player context. */
export function setPlayerStatus(uuid: string | null, playing: boolean) {
  if (status.uuid === uuid && status.playing === playing) return;

  status = { uuid, playing };
  for (const listener of listeners) listener();
}

export function subscribeToPlayerStatus(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPlayerStatus() {
  return status;
}
