/** Host-decided limits for components whose presentation cannot be verified. */
const animationIds=new Set(['slide-up','fade','fade-up','scale-in','slide-left','type-on']);
const effectIds=new Set(['frame-overlay','end-spanning-layer']);
export const unsupportedStandaloneAnimation=id=>animationIds.has(id);
export const unsupportedNestedMediaEffect=id=>effectIds.has(id);
