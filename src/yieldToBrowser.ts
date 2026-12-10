/** Separate CPU work into browser tasks so that input and rendering can run between them. */
export const yieldToBrowser = () => new Promise<void>(resolve => setTimeout(resolve, 0));
