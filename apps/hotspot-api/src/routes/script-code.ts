import { v7 as uuidv7 } from "uuid";

/** Length of a stripped uuid v7 (32 hex chars). */
export const SCRIPT_CODE_LENGTH = 32;

/**
 * Bearer capability code for GET /script/:code (onboarding .rsc download):
 * uuid v7 without dashes — opaque and unguessable, so possession of the code
 * IS the authorization (capability URL). Assigned per tenant at seed /
 * onboarding time and never rotated silently.
 */
export const newScriptCode = (): string => uuidv7().replaceAll("-", "");
