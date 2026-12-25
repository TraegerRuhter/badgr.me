/** Only one copy of the phone app is ever open. */
export const claim = async (_what: string, _forMs?: number): Promise<boolean> => true;
