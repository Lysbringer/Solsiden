/** Text for an error shown to the user, without Electron's "Error invoking remote method" prefix. */
export function errorText(error: unknown): string {
 const raw = error instanceof Error ? error.message : String(error);
 return raw.replace(/^(Error: )?Error invoking remote method '[^']+': (Error: )?/, '');
}
