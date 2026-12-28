export function normalizeMatching(value) {
  return {quotes: value?.quotes !== false, context: value?.context !== false, commonNames: value?.commonNames === true};
}
