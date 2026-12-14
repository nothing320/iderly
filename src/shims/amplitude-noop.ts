export class Identify {
  set(_key: string, _value: unknown): this {
    return this;
  }
  setOnce(_key: string, _value: unknown): this {
    return this;
  }
  add(_key: string, _value: number): this {
    return this;
  }
  append(_key: string, _value: unknown): this {
    return this;
  }
  prepend(_key: string, _value: unknown): this {
    return this;
  }
  unset(_key: string): this {
    return this;
  }
  clearAll(): this {
    return this;
  }
}

const okResult = () => ({
  promise: Promise.resolve({
    code: 200,
    message: "ok",
    event: { event_type: "noop" },
  }),
});

export function init(_apiKey?: string, _userIdOrOptions?: unknown, _options?: unknown) {
  return okResult();
}

export function setUserId(_userId?: string) {}

export function setDeviceId(_deviceId: string) {}

export function identify(_identifyObj: unknown, _eventOptions?: unknown) {
  return okResult();
}

export function track(_eventInput: unknown, _eventProperties?: unknown, _eventOptions?: unknown) {
  return okResult();
}

export function flush() {
  return okResult();
}

export function reset() {}

export function setOptOut(_optOut: boolean) {}

export function getSessionId(): number | undefined {
  return undefined;
}

export function getDeviceId(): string | undefined {
  return undefined;
}

export function getUserId(): string | undefined {
  return undefined;
}

export const Types = {};

export default {
  Identify,
  init,
  setUserId,
  setDeviceId,
  identify,
  track,
  flush,
  reset,
  setOptOut,
  getSessionId,
  getDeviceId,
  getUserId,
  Types,
};
