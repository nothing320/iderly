const nativeFetch: typeof globalThis.fetch = (...args) =>
  globalThis.fetch(...args);

export const Headers = globalThis.Headers;
export const Request = globalThis.Request;
export const Response = globalThis.Response;
export { nativeFetch as fetch };
export default nativeFetch;
