/** A public http(s) address resolved against `base`, or undefined for anything else (other schemes, credentials, invalid text). */
export function safeURL(value: string, base: string) { try { const u=new URL(value,base); return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password ? u.href : undefined; } catch { return undefined; } }
