// TEMP until the kit lands: replaced by lib/games/kit/engine's GameError.
export class GameError extends Error {
  constructor(message: string, public status = 409) {
    super(message);
  }
}
