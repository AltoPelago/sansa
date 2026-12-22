import { evaluateStringText } from '../../src/aeonic-string.js';

// Keep duplicate keys and malformed JSON visible to the admission parser.
self.onmessage = ({ data }) => self.postMessage(evaluateStringText(data));
