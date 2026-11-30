// Hermes does not expose DOMException, while livekit-client uses it when
// constructing browser-compatible WebRTC errors. Install the smallest native
// compatible implementation before any LiveKit modules are evaluated.
if (typeof globalThis.DOMException === 'undefined') {
  class NativeDOMException extends Error {
    readonly name: string;
    readonly code: number;

    constructor(message = '', name = 'Error') {
      super(message);
      this.name = name;
      this.code = 0;
    }
  }

  globalThis.DOMException = NativeDOMException as unknown as typeof DOMException;
}
