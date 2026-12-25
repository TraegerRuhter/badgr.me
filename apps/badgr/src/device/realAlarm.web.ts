export const hasRealAlarms = (): boolean => false;
export const askRealAlarms = async (): Promise<boolean> => false;
export const phoneRings = (_key: string): boolean => false;
export const hushPhone = (): void => {};
export const realAlarmsBlocked = (): boolean => false;
export const realAlarms = (): { count: number; trouble: string } => ({ count: 0, trouble: '' });
