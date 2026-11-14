export interface ClaimParams {
  p: string;
  sig: string;
}

/** Extract p/sig from a claim URL query string. */
export const parseClaimParams = (search: string): ClaimParams | null => {
  const params = new URLSearchParams(search);
  const p = params.get("p");
  const sig = params.get("sig");
  if (!(p && sig)) {
    return null;
  }
  return { p, sig };
};
