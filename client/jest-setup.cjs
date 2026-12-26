// jsdom does not provide the encoder that every browser has.
globalThis.TextEncoder ??= require('node:util').TextEncoder;
